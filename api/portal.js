import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const cookieName = 'geiot_gestao';
const sessionLength = 4 * 60 * 60;
const allowedActions = new Set(['iniciar', 'lote', 'previa', 'confirmar', 'historico']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function equal(a, b) {
  const hash = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

function signature(payload) {
  return createHmac('sha256', process.env.GEIOT_SESSION_SECRET).update(payload).digest('hex');
}

function signedIn(req) {
  const cookie = (req.headers.cookie || '').split(/;\s*/).find((entry) => entry.startsWith(cookieName + '='));
  const [expires, nonce, mac] = (cookie?.slice(cookieName.length + 1) || '').split('.');
  return /^\d+$/.test(expires) && Number(expires) > Date.now() &&
    Boolean(nonce && mac && equal(mac, signature(expires + '.' + nonce)));
}

function setSession(res, enabled) {
  const expires = Date.now() + sessionLength * 1000;
  const payload = expires + '.' + randomBytes(16).toString('hex');
  const value = enabled ? payload + '.' + signature(payload) : '';
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
    (enabled ? sessionLength : 0) + secure);
}

function supabaseKey() {
  return (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function databaseError(code, status) {
  const messages = {
    URL: 'Confira a URL do projeto Supabase na Vercel.',
    CONEXAO: 'A função da Vercel não conseguiu acessar o Supabase. Confira a URL e se o projeto está ativo.',
    CHAVE: 'O Supabase recusou a chave ou a permissão da API. Confira se a chave pertence ao mesmo projeto e é de servidor.',
    MIGRACAO: 'A função geiot_portal não foi encontrada. Confira se a migração foi executada no Supabase conectado.',
    API: 'Confira se a Data API do Supabase está ativa e se o esquema public está exposto.',
    SUPABASE: 'O Supabase retornou um erro. Consulte os logs da função na Vercel.'
  };
  console.error('GEIOT Supabase', { code, status });
  return Object.assign(new Error(messages[code]), { status: 502, code });
}

async function database(acao, entrada = {}) {
  const key = supabaseKey();
  if (key.startsWith('sb_publishable_')) throw databaseError('CHAVE');
  let url;
  try {
    url = new URL('/rest/v1/rpc/geiot_portal', process.env.SUPABASE_URL.trim());
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
  } catch {
    throw databaseError('URL');
  }
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ acao, entrada }),
      redirect: 'error',
      signal: AbortSignal.timeout(45000)
    });
  } catch {
    throw databaseError('CONEXAO');
  }
  const result = await response.json().catch(() => null);
  if (response.ok && result !== null) return result;
  if (result?.code === 'P0001') throw Object.assign(new Error(result.message), { status: 409 });
  if (result?.code === 'PGRST202') throw databaseError('MIGRACAO', response.status);
  if (result?.code === 'PGRST106' || response.status === 404) throw databaseError('API', response.status);
  if ([401, 403].includes(response.status) || result?.code === '42501') {
    throw databaseError('CHAVE', response.status);
  }
  throw databaseError('SUPABASE', response.status);
}

function validInput(action, data) {
  if (action === 'iniciar') {
    const exportTime = Date.parse(data.exportado);
    return Number.isInteger(data.total) && data.total > 0 && data.total <= 100000 &&
      typeof data.arquivo === 'string' && data.arquivo.length <= 255 && /\.xls$/i.test(data.arquivo) &&
      typeof data.exportado === 'string' && Number.isFinite(exportTime) &&
      exportTime >= Date.UTC(2026, 0, 1) && exportTime <= Date.now() + 300000;
  }
  if (action === 'historico') return true;
  if (typeof data.id !== 'string' || !uuid.test(data.id)) return false;
  if (action !== 'lote') return true;
  return Array.isArray(data.linhas) && data.linhas.length > 0 && data.linhas.length <= 250 &&
    Buffer.byteLength(JSON.stringify(data.linhas)) <= 1000000 &&
    data.linhas.every((row) => Array.isArray(row) && row.length === 19 &&
      row.every((value) => value === null || (typeof value === 'string' && !value.includes('\0'))) &&
      /^[1-9]\d{0,29}$/.test(row[18]) && /^\d{4}-\d{2}-\d{2}T/.test(row[8]) &&
      Number.isFinite(Date.parse(row[8])) && row[8].slice(0, 4) >= '2026');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ erro: 'Método inválido.' });
  }
  try {
    if (!process.env.SUPABASE_URL || !supabaseKey() ||
        !process.env.GEIOT_PASSWORD || !process.env.GEIOT_SESSION_SECRET) {
      return res.status(503).json({ erro: 'A conexão com a base do portal ainda precisa ser configurada.' });
    }
    if (req.method === 'GET') {
      if (req.query.sessao === '1') return res.json({ autorizado: signedIn(req) });
      return res.json(await database('painel'));
    }
    if (!req.headers['content-type']?.startsWith('application/json') ||
        (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) {
      return res.status(403).json({ erro: 'Origem ou formato inválido.' });
    }
    const data = req.body ?? {};
    if (data.acao === 'login') {
      const forwarded = String(req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress || 'local');
      const origem = createHmac('sha256', process.env.GEIOT_SESSION_SECRET).update(forwarded).digest('hex');
      if (!(await database('login', { origem }))) {
        return res.status(429).json({ erro: 'Limite de tentativas atingido. Tente novamente em 15 minutos.' });
      }
      if (typeof data.senha !== 'string' || !equal(data.senha, process.env.GEIOT_PASSWORD)) {
        return res.status(401).json({ erro: 'Senha incorreta.' });
      }
      setSession(res, true);
      return res.json({ autorizado: true });
    }
    if (data.acao === 'sair') {
      setSession(res, false);
      return res.json({ autorizado: false });
    }
    if (!signedIn(req)) return res.status(401).json({ erro: 'Entre na área de gestão.' });
    if (!allowedActions.has(data.acao) || !validInput(data.acao, data)) {
      return res.status(400).json({ erro: 'Dados de importação inválidos.' });
    }
    return res.json(await database(data.acao, data));
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ erro: error.message });
    if (error.status === 502 && error.code) {
      return res.status(502).json({ erro: error.message + ' (' + error.code + ')', codigo: error.code });
    }
    return res.status(502).json({ erro: 'Falha na comunicação com a base. Confira a configuração ou tente novamente.' });
  }
}
