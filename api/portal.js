import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

const packageVersion = (() => {
  try {
    return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || '0.3.12';
  } catch {
    return '0.3.12';
  }
})();

const cookieName = 'geiot_gestao';
const controllersCookie = 'geiot_controladores';
const sessionLength = 4 * 60 * 60;
const allowedActions = new Set(['iniciar', 'lote', 'previa', 'confirmar', 'historico']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fallbackSessionSecret = randomBytes(32).toString('hex');

export const SEM_INFORMACAO = '__SEM_INFORMACAO__';

export function classificarStatus(valor) {
  if (valor === null || valor === undefined || valor === SEM_INFORMACAO) return 'excluido';
  const normalizado = String(valor).trim().toLowerCase();
  if (!normalizado) return 'excluido';
  if (normalizado === 'finalizado') return 'finalizado';
  if (normalizado === 'executando') return 'em_aberto';
  return 'excluido';
}

function valorDimensao(valor) {
  const texto = valor === null || valor === undefined ? '' : String(valor).trim();
  return texto || SEM_INFORMACAO;
}

function labelDimensao(valor) {
  return valor === SEM_INFORMACAO ? 'Sem informação' : valor;
}

function isValidYmd(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function addDaysYmd(ymd, days) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SORT_COLUMNS = new Set([
  'oid', 'numero', 'data', 'encerramento', 'tipo', 'subtipo', 'endereco', 'status', 'area', 'motivo', 'criador', 'acionador'
]);
const SORT_DIRECTIONS = new Set(['asc', 'desc']);
const ptCollatorBase = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const ptCollatorFull = new Intl.Collator('pt-BR');

const searchDateFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
});

function normalizeSearch(value) {
  return (value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function parsePainelParams(query = {}) {
  const cleanText = (val) => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 255) return null;
    return trimmed;
  };

  const dataInicio = cleanText(query.dataInicio);
  const dataFim = cleanText(query.dataFim);
  if (dataInicio && !isValidYmd(dataInicio)) {
    throw Object.assign(new Error('Data inicial inválida.'), { status: 400 });
  }
  if (dataFim && !isValidYmd(dataFim)) {
    throw Object.assign(new Error('Data final inválida.'), { status: 400 });
  }
  const horaInicio = query.horaInicio || null;
  const horaFim = query.horaFim || null;
  const validTime = (time, date) => time === null ||
    (date && typeof time === 'string' && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(time));
  if (!validTime(horaInicio, dataInicio) || !validTime(horaFim, dataFim)) {
    throw Object.assign(new Error('Informe um horário válido junto da respectiva data.'), { status: 400 });
  }
  if (dataInicio && dataFim && dataInicio + (horaInicio || '00:00') > dataFim + (horaFim || '23:59')) {
    throw Object.assign(new Error('O início do período não pode ser posterior ao fim.'), { status: 400 });
  }

  const rawStatuses = Array.isArray(query.status)
    ? query.status
    : typeof query.status === 'string'
      ? [query.status]
      : [];
  const statuses = Array.from(new Set(rawStatuses.map(cleanText).filter(Boolean)));

  const rawOrdem = cleanText(query.ordem);
  const ordem = rawOrdem ? rawOrdem.toLowerCase() : 'data';
  if (!SORT_COLUMNS.has(ordem)) {
    throw Object.assign(new Error('Coluna de ordenação inválida.'), { status: 400 });
  }

  const rawDirecao = cleanText(query.direcao);
  const direcao = rawDirecao ? rawDirecao.toLowerCase() : (ordem === 'data' ? 'desc' : 'asc');
  if (!SORT_DIRECTIONS.has(direcao)) {
    throw Object.assign(new Error('Direção de ordenação inválida.'), { status: 400 });
  }

  const paginaRaw = Number.parseInt(String(query.pagina ?? '1'), 10);
  const tamanhoRaw = Number.parseInt(String(query.tamanho ?? '15'), 10);
  const pagina = Number.isFinite(paginaRaw) && paginaRaw >= 1 ? paginaRaw : 1;
  const tamanho = Number.isFinite(tamanhoRaw) ? Math.min(100, Math.max(1, tamanhoRaw)) : 15;

  // Keep the scalar value for callers using the previous SQL migration.
  const dimensions = {};
  for (const key of ['tipo', 'subtipo', 'area', 'motivo']) {
    const raw = Array.isArray(query[key]) ? query[key] : [query[key]];
    const values = [...new Set(raw.map(cleanText).filter(Boolean))];
    dimensions[key] = values[0] || null;
    if (values.length > 1) dimensions[key + 'Valores'] = values;
  }

  return {
    dataInicio: dataInicio || null,
    dataFim: dataFim || null,
    horaInicio,
    horaFim,
    oid: cleanText(query.oid),
    busca: cleanText(query.busca),
    ...dimensions,
    statuses,
    ordem,
    direcao,
    pagina,
    tamanho
  };
}

function isVercelRuntime() {
  return Boolean(process.env.VERCEL);
}

function supabaseUrl() {
  return (process.env.SUPABASE_URL || '').trim();
}

function supabaseKey() {
  return (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function hasSupabaseConfig() {
  return Boolean(supabaseUrl() && supabaseKey());
}

function missingVercelConfig() {
  const missing = [];
  if (!supabaseUrl()) missing.push('SUPABASE_URL');
  if (!supabaseKey()) missing.push('SUPABASE_SECRET_KEY (ou SUPABASE_SERVICE_ROLE_KEY)');
  if (!process.env.GEIOT_PASSWORD) missing.push('GEIOT_PASSWORD');
  if (!process.env.GEIOT_SESSION_SECRET) missing.push('GEIOT_SESSION_SECRET');
  return missing;
}

function sessionSecret() {
  if (isVercelRuntime()) {
    return process.env.GEIOT_SESSION_SECRET;
  }
  return process.env.GEIOT_SESSION_SECRET || fallbackSessionSecret;
}

function equal(a, b) {
  const hash = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

function signature(payload, name) {
  // Preserve existing management sessions while keeping controller sessions separate.
  if (name !== cookieName) payload = name + ':' + payload;
  return createHmac('sha256', sessionSecret()).update(payload).digest('hex');
}

function signedIn(req, name = cookieName) {
  const cookie = (req.headers.cookie || '').split(/;\s*/).find((entry) => entry.startsWith(name + '='));
  const [expires, nonce, mac] = (cookie?.slice(name.length + 1) || '').split('.');
  return /^\d+$/.test(expires) && Number(expires) > Date.now() &&
    Boolean(nonce && mac && equal(mac, signature(expires + '.' + nonce, name)));
}

function setSession(req, res, enabled, name = cookieName) {
  const expires = Date.now() + sessionLength * 1000;
  const payload = expires + '.' + randomBytes(16).toString('hex');
  const value = enabled ? payload + '.' + signature(payload, name) : '';
  const maxAge = enabled ? sessionLength : 0;
  let cookieAttrs;
  if (isVercelRuntime()) {
    cookieAttrs = '; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=';
  } else {
    const isHttps = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
    cookieAttrs = isHttps
      ? '; Path=/; HttpOnly; SameSite=None; Secure; Max-Age='
      : '; Path=/; HttpOnly; SameSite=Strict; Max-Age=';
  }
  res.setHeader('Set-Cookie', name + '=' + value + cookieAttrs + maxAge);
}

// Fallback em memória restrito ao desenvolvimento e aos testes locais (nunca usado na Vercel).
const mem = {
  importacoes: new Map(),
  pendentes: new Map(),
  ocorrencias: new Map(),
  tentativas: new Map(),
  versao: 0,
  seeded: false
};

function seedDevPreviewData() {
  if (mem.seeded || isVercelRuntime() || hasSupabaseConfig() || process.env.GEIOT_EMPTY_LOCAL === '1') {
    return;
  }
  mem.seeded = true;
  const impId = '00000000-0000-4000-8000-000000000001';
  const exportadoEm = '2026-12-04T08:00:00-03:00';
  const aplicadoEm = '2026-12-04T08:05:00-03:00';

  const catalog = [
    { tipo: 'Semafórica', subtipo: 'Semáforo apagado', area: 'Centro', status: 'Finalizado', motivo: 'Equipe atuou no local' },
    { tipo: 'Semafórica', subtipo: 'Semáforo em amarelo intermitente', area: 'Centro', status: 'Executando', motivo: null },
    { tipo: 'Semafórica', subtipo: 'Lâmpada queimada', area: 'Barreiro', status: 'Finalizado', motivo: 'Substituição concluída' },
    { tipo: 'Trânsito', subtipo: 'Acidente com vítima', area: 'Pampulha', status: 'Executando', motivo: null },
    { tipo: 'Trânsito', subtipo: 'Veículo avariado em via arterial', area: 'Venda Nova', status: 'Finalizado', motivo: 'Via liberada' },
    { tipo: 'Trânsito', subtipo: 'Congestionamento atípico', area: 'Centro-Sul', status: 'Executando', motivo: null },
    { tipo: 'Sinalização', subtipo: 'Placa danificada', area: 'Noroeste', status: 'Cancelado', motivo: 'Duplicidade de registro' },
    { tipo: 'Fiscalização', subtipo: 'Estacionamento irregular', area: 'Leste', status: 'Finalizado', motivo: 'Autuação realizada' },
    { tipo: 'Fiscalização', subtipo: null, area: null, status: 'Executando', motivo: null },
    { tipo: null, subtipo: null, area: 'Oeste', status: 'Cancelado', motivo: 'Duplicidade de registro' }
  ];

  const dates = [
    '2026-12-01T08:15:00-03:00',
    '2026-12-01T14:40:00-03:00',
    '2026-12-02T09:20:00-03:00',
    '2026-12-02T17:05:00-03:00',
    '2026-12-03T11:30:00-03:00',
    '2026-12-04T07:50:00-03:00'
  ];
  const criadores = ['operador.geiot', 'cco.bhtrans', 'central.156', 'agente.transito'];
  const acionadores = ['despacho.centro', 'despacho.norte', null, 'plantao.geiot'];

  for (let i = 1; i <= 32; i++) {
    const c = catalog[(i - 1) % catalog.length];
    const dt = dates[(i - 1) % dates.length];
    const oid = String(2026000 + i);
    const row = [
      `2026-${String(i).padStart(4, '0')}`,
      c.status,
      c.tipo,
      c.subtipo,
      i % 2 ? 'Avenida do Contorno' : 'Rua São Paulo',
      c.area,
      null,
      null,
      dt,
      c.status === 'Finalizado' ? new Date(Date.parse(dt) + 3600000).toISOString() : null,
      criadores[i % criadores.length],
      acionadores[i % acionadores.length],
      null,
      null,
      null,
      c.motivo,
      null,
      null,
      oid
    ];
    mem.ocorrencias.set(oid, {
      oid,
      dados: row,
      exportado_em: new Date(exportadoEm).toISOString(),
      importacao: impId
    });
  }

  mem.importacoes.set(impId, {
    id: impId,
    arquivo: 'previa_local_geiot.xls',
    exportado_em: new Date(exportadoEm).toISOString(),
    total: 32,
    criado_em: Date.parse(exportadoEm),
    aplicado_em: new Date(aplicadoEm).toISOString(),
    resumo: {
      novos: 32,
      alterados: 0,
      status: 0,
      finalizados: 0,
      deixaramFinalizado: 0,
      semAlteracao: 0,
      antigos: 0,
      conflitos: 0
    },
    versao_previa: 0
  });
  mem.versao = 1;
}

function sortDimEntries(entries) {
  return entries.sort((a, b) => {
    const aSem = a.valor === SEM_INFORMACAO;
    const bSem = b.valor === SEM_INFORMACAO;
    if (aSem !== bSem) return aSem ? 1 : -1;
    return a.label.localeCompare(b.label, 'pt-BR');
  });
}

function aggregateCounts(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const val = keyFn(item);
    map.set(val, (map.get(val) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([valor, total]) => ({ valor, label: labelDimensao(valor), total }))
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      const aSem = a.valor === SEM_INFORMACAO;
      const bSem = b.valor === SEM_INFORMACAO;
      if (aSem !== bSem) return aSem ? 1 : -1;
      return a.label.localeCompare(b.label, 'pt-BR');
    });
}

function normTrim(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor).trim();
}

function comparePortugueseText(a, b) {
  const base = ptCollatorBase.compare(a, b);
  if (base !== 0) return base;
  return ptCollatorFull.compare(a, b);
}

function compareOidTieBreaker(oidA, oidB) {
  const sA = normTrim(oidA);
  const sB = normTrim(oidB);
  const nA = /^\d+$/.test(sA);
  const nB = /^\d+$/.test(sB);
  if (nA !== nB) return nA ? -1 : 1;
  if (nA && nB) {
    const bA = BigInt(sA);
    const bB = BigInt(sB);
    if (bA !== bB) return bA < bB ? -1 : 1;
  }
  return sA < sB ? -1 : sA > sB ? 1 : 0;
}

function getRowSortValue(row, ordem) {
  switch (ordem) {
    case 'oid': return row.oid;
    case 'numero': return row.numero;
    case 'data': return row.data;
    case 'encerramento': return row.encerramento;
    case 'tipo': return row.tipoRaw;
    case 'subtipo': return row.subtipoRaw;
    case 'endereco': return row.endereco;
    case 'status': return row.statusRaw;
    case 'area': return row.areaRaw;
    case 'motivo': return row.motivoRaw;
    case 'criador': return row.criador;
    case 'acionador': return row.acionador;
    default: return row.data;
  }
}

function compareOcorrencias(a, b, ordem, direcao) {
  const strA = normTrim(getRowSortValue(a, ordem));
  const strB = normTrim(getRowSortValue(b, ordem));
  const emptyA = strA === '';
  const emptyB = strB === '';
  if (emptyA !== emptyB) return emptyA ? 1 : -1;
  if (emptyA && emptyB) return compareOidTieBreaker(a.oid, b.oid);

  const dir = direcao === 'asc' ? 1 : -1;

  if (ordem === 'data' || ordem === 'encerramento') {
    const tsA = Date.parse(strA);
    const tsB = Date.parse(strB);
    const validA = Number.isFinite(tsA);
    const validB = Number.isFinite(tsB);
    if (validA !== validB) return validA ? -1 : 1;
    if (validA && validB && tsA !== tsB) {
      return (tsA < tsB ? -1 : 1) * dir;
    }
    return compareOidTieBreaker(a.oid, b.oid);
  }

  if (ordem === 'oid' || ordem === 'numero') {
    const numA = /^\d+$/.test(strA);
    const numB = /^\d+$/.test(strB);
    if (numA !== numB) return numA ? -1 : 1;
    if (numA && numB) {
      const bA = BigInt(strA);
      const bB = BigInt(strB);
      if (bA !== bB) return (bA < bB ? -1 : 1) * dir;
      return compareOidTieBreaker(a.oid, b.oid);
    }
  }

  const textCmp = comparePortugueseText(strA, strB);
  if (textCmp !== 0) return textCmp * dir;
  return compareOidTieBreaker(a.oid, b.oid);
}

function memoryDatabase(acao, entrada = {}) {
  seedDevPreviewData();
  const now = Date.now();

  if (acao === 'login') {
    for (const [key, item] of mem.tentativas.entries()) {
      if (item.inicio < now - 60 * 60 * 1000) mem.tentativas.delete(key);
    }
    const origem = String(entrada.origem || '');
    const existing = mem.tentativas.get(origem);
    let total = 1;
    if (existing && existing.inicio >= now - 15 * 60 * 1000) {
      total = existing.total + 1;
      existing.total = total;
    } else {
      mem.tentativas.set(origem, { inicio: now, total: 1 });
    }
    return total <= 10;
  }

  if (acao === 'detalhes') return { valores: mem.ocorrencias.get(entrada.oid)?.dados ?? null };

  if (acao === 'painel') {
    let atualizado = null;
    for (const imp of mem.importacoes.values()) {
      if (imp.aplicado_em && (!atualizado || imp.aplicado_em > atualizado)) {
        atualizado = imp.aplicado_em;
      }
    }

    const dIni = entrada.dataInicio || null;
    const dFim = entrada.dataFim || null;
    const tsIni = dIni || dFim
      ? Date.parse((dIni || dFim) + 'T' + (entrada.horaInicio || '00:00') + ':00-03:00')
      : null;
    const tsFimExcl = entrada.horaFim
      ? Date.parse(dFim + 'T' + entrada.horaFim + ':00-03:00') + 60000
      : dFim || dIni ? Date.parse(addDaysYmd(dFim || dIni, 1) + 'T00:00:00-03:00') : null;

    const statusSet = Array.isArray(entrada.statuses) && entrada.statuses.length > 0
      ? new Set(entrada.statuses)
      : null;

    const allBase = Array.from(mem.ocorrencias.values()).map((item) => {
      const statusTrimmed = item.dados[1] === null || item.dados[1] === undefined
        ? ''
        : String(item.dados[1]).trim();
      return {
        oid: item.oid,
        numero: item.dados[0],
        data: item.dados[8],
        encerramento: item.dados[9],
        dataTs: item.dados[8] ? Date.parse(item.dados[8]) : NaN,
        statusRaw: item.dados[1],
        tipoRaw: item.dados[2],
        subtipoRaw: item.dados[3],
        endereco: item.dados[4],
        areaRaw: item.dados[5],
        motivoRaw: item.dados[15],
        statusVal: statusTrimmed || null,
        tipoVal: valorDimensao(item.dados[2]),
        subtipoVal: valorDimensao(item.dados[3]),
        areaVal: valorDimensao(item.dados[5]),
        motivoVal: valorDimensao(item.dados[15]),
        criador: item.dados[10],
        acionador: item.dados[11]
      };
    });

    const tiposSet = new Set();
    const subtiposSet = new Set();
    const subtiposPorTipoMap = new Map();
    const statusesSet = new Set();
    const areasSet = new Set();
    const motivosSet = new Set();

    for (const row of allBase) {
      tiposSet.add(row.tipoVal);
      subtiposSet.add(row.subtipoVal);
      if (!subtiposPorTipoMap.has(row.tipoVal)) subtiposPorTipoMap.set(row.tipoVal, new Set());
      subtiposPorTipoMap.get(row.tipoVal).add(row.subtipoVal);
      if (row.statusVal) statusesSet.add(row.statusVal);
      areasSet.add(row.areaVal);
      motivosSet.add(row.motivoVal);
    }

    const subtiposPorTipo = {};
    for (const [tVal, sSet] of subtiposPorTipoMap.entries()) {
      subtiposPorTipo[tVal] = sortDimEntries(
        Array.from(sSet).map((v) => ({ valor: v, label: labelDimensao(v) }))
      );
    }

    const termos = normalizeSearch(entrada.busca).split(/\s+/).filter(Boolean);
    const tipoValues = new Set(entrada.tipoValores || [entrada.tipo]);
    const subtipoValues = new Set(entrada.subtipoValores || [entrada.subtipo]);
    const areaValues = new Set(entrada.areaValores || [entrada.area]);
    const motivoValues = new Set(entrada.motivoValores || [entrada.motivo]);

    const filtradas = allBase.filter((row) => {
      if (entrada.oid && normTrim(row.oid) !== entrada.oid) return false;
      if (tsIni !== null) {
        if (!Number.isFinite(row.dataTs) || row.dataTs < tsIni || row.dataTs >= tsFimExcl) return false;
      }
      if (entrada.tipo && !tipoValues.has(row.tipoVal)) return false;
      if (entrada.subtipo && !subtipoValues.has(row.subtipoVal)) return false;
      if (statusSet && (!row.statusVal || !statusSet.has(row.statusVal))) return false;
      if (entrada.area && !areaValues.has(row.areaVal)) return false;
      if (entrada.motivo && !motivoValues.has(row.motivoVal)) return false;
      if (!termos.length) return true;
      const dataLocal = Number.isFinite(row.dataTs) ? searchDateFormat.format(row.dataTs) : '';
      const encerramentoTs = Date.parse(row.encerramento);
      const encerramentoLocal = Number.isFinite(encerramentoTs) ? searchDateFormat.format(encerramentoTs) : '';
      const texto = normalizeSearch([
        row.oid, row.numero, row.data, dataLocal, row.encerramento, encerramentoLocal,
        row.tipoRaw, row.subtipoRaw,
        row.endereco, row.statusRaw, row.areaRaw, row.motivoRaw, row.acionador
      ].join(' '));
      return termos.every((termo) => texto.includes(termo));
    });

    const ordem = SORT_COLUMNS.has(entrada.ordem) ? entrada.ordem : 'data';
    const direcao = SORT_DIRECTIONS.has(entrada.direcao) ? entrada.direcao : (ordem === 'data' ? 'desc' : 'asc');

    filtradas.sort((a, b) => compareOcorrencias(a, b, ordem, direcao));

    const tamanhoPagina = Math.min(100, Math.max(1, Number(entrada.tamanho) || 15));
    const totalFiltrado = filtradas.length;
    const totalPaginas = Math.max(1, Math.ceil(totalFiltrado / tamanhoPagina));
    const pagina = Math.min(Math.max(1, Number(entrada.pagina) || 1), totalPaginas);
    const offset = (pagina - 1) * tamanhoPagina;

    const ocorrencias = filtradas.slice(offset, offset + tamanhoPagina).map((item) => ({
      oid: item.oid,
      numero: item.numero,
      data: item.data,
      encerramento: item.encerramento,
      tipo: item.tipoRaw,
      subtipo: item.subtipoRaw,
      endereco: item.endereco,
      status: item.statusRaw,
      area: item.areaRaw,
      motivo: item.motivoRaw,
      criador: item.criador,
      acionador: item.acionador
    }));

    const proporcao = { finalizado: 0, emAberto: 0, excluidos: 0 };
    for (const row of filtradas) {
      const cat = classificarStatus(row.statusVal);
      if (cat === 'finalizado') proporcao.finalizado += 1;
      else if (cat === 'em_aberto') proporcao.emAberto += 1;
      else proporcao.excluidos += 1;
    }

    return {
      total: allBase.length,
      totalFiltrado,
      atualizado,
      pagina,
      tamanhoPagina,
      totalPaginas,
      ordenacao: { ordem, direcao },
      ocorrencias,
      graficos: {
        porTipo: aggregateCounts(filtradas, (r) => r.tipoVal),
        porMotivo: aggregateCounts(filtradas, (r) => r.motivoVal),
        porSubtipo: aggregateCounts(filtradas, (r) => r.subtipoVal),
        proporcao
      },
      opcoes: {
        tipos: sortDimEntries(Array.from(tiposSet).map((v) => ({ valor: v, label: labelDimensao(v) }))),
        subtipos: sortDimEntries(Array.from(subtiposSet).map((v) => ({ valor: v, label: labelDimensao(v) }))),
        subtiposPorTipo,
        statuses: Array.from(statusesSet)
          .sort((a, b) => a.localeCompare(b, 'pt-BR'))
          .map((v) => ({
            valor: v,
            label: v,
            categoria: classificarStatus(v)
          })),
        areas: sortDimEntries(Array.from(areasSet).map((v) => ({ valor: v, label: labelDimensao(v) }))),
        motivos: sortDimEntries(Array.from(motivosSet).map((v) => ({ valor: v, label: labelDimensao(v) })))
      }
    };
  }

  if (acao === 'historico') {
    return Array.from(mem.importacoes.values())
      .filter((imp) => imp.aplicado_em !== null)
      .sort((a, b) => (b.aplicado_em < a.aplicado_em ? -1 : b.aplicado_em > a.aplicado_em ? 1 : 0))
      .slice(0, 20)
      .map((imp) => ({
        arquivo: imp.arquivo,
        exportado_em: imp.exportado_em,
        aplicado_em: imp.aplicado_em,
        resumo: imp.resumo
      }));
  }

  if (acao === 'iniciar') {
    for (const [id, imp] of mem.importacoes.entries()) {
      if (imp.aplicado_em === null && imp.criado_em < now - 24 * 60 * 60 * 1000) {
        mem.importacoes.delete(id);
        mem.pendentes.delete(id);
      }
    }
    const id = randomUUID();
    mem.importacoes.set(id, {
      id,
      arquivo: entrada.arquivo,
      exportado_em: new Date(entrada.exportado).toISOString(),
      total: entrada.total,
      criado_em: now,
      aplicado_em: null,
      resumo: null,
      versao_previa: null
    });
    mem.pendentes.set(id, new Map());
    return { id };
  }

  const lote = mem.importacoes.get(entrada.id);
  if (!lote) throw Object.assign(new Error('Importação não encontrada.'), { status: 409 });
  if (lote.aplicado_em !== null) return lote.resumo;

  const pendentes = mem.pendentes.get(lote.id) || new Map();

  if (acao === 'lote') {
    if (lote.versao_previa !== null) {
      throw Object.assign(new Error('A prévia já foi calculada para este envio.'), { status: 409 });
    }
    for (const item of entrada.linhas) {
      const oid = item[18];
      const existing = pendentes.get(oid);
      if (!existing) {
        pendentes.set(oid, item);
      } else if (JSON.stringify(existing) !== JSON.stringify(item)) {
        throw Object.assign(new Error('Envio incompleto ou com OIDs duplicados.'), { status: 409 });
      }
    }
    mem.pendentes.set(lote.id, pendentes);
    if (pendentes.size > lote.total) {
      throw Object.assign(new Error('O envio excedeu a quantidade de registros informada.'), { status: 409 });
    }
    return {};
  }

  if (acao !== 'previa' && acao !== 'confirmar') {
    throw Object.assign(new Error('Ação inválida.'), { status: 409 });
  }
  if (pendentes.size !== lote.total) {
    throw Object.assign(new Error('Envio incompleto ou com OIDs duplicados.'), { status: 409 });
  }

  const revisao = mem.versao;
  const loteExp = Date.parse(lote.exportado_em);
  const comparacao = {
    novos: 0,
    alterados: 0,
    status: 0,
    finalizados: 0,
    deixaramFinalizado: 0,
    semAlteracao: 0,
    antigos: 0,
    conflitos: 0
  };

  for (const [oid, dados] of pendentes.entries()) {
    const atual = mem.ocorrencias.get(oid);
    if (!atual) {
      comparacao.novos += 1;
      continue;
    }
    const sameContent = JSON.stringify(dados) === JSON.stringify(atual.dados);
    if (sameContent) {
      comparacao.semAlteracao += 1;
      continue;
    }
    const atualExp = Date.parse(atual.exportado_em);
    if (loteExp > atualExp) {
      comparacao.alterados += 1;
      if (dados[1] !== atual.dados[1]) comparacao.status += 1;
      const pFin = (dados[1] ?? '').trim().toLowerCase() === 'finalizado';
      const cFin = (atual.dados[1] ?? '').trim().toLowerCase() === 'finalizado';
      if (pFin && !cFin) comparacao.finalizados += 1;
      if (cFin && !pFin) comparacao.deixaramFinalizado += 1;
    } else if (loteExp < atualExp) {
      comparacao.antigos += 1;
    } else {
      comparacao.conflitos += 1;
    }
  }

  if (acao === 'previa') {
    lote.versao_previa = revisao;
    return comparacao;
  }
  if (lote.versao_previa !== revisao) {
    throw Object.assign(new Error('A base foi atualizada. Recalcule a prévia antes de confirmar.'), { status: 409 });
  }
  if (comparacao.conflitos > 0) {
    throw Object.assign(new Error('Há registros divergentes com a mesma data e hora de exportação.'), { status: 409 });
  }

  for (const [oid, dados] of pendentes.entries()) {
    const atual = mem.ocorrencias.get(oid);
    if (!atual || loteExp > Date.parse(atual.exportado_em)) {
      mem.ocorrencias.set(oid, {
        oid,
        dados,
        exportado_em: lote.exportado_em,
        importacao: lote.id
      });
    }
  }

  lote.aplicado_em = new Date().toISOString();
  lote.resumo = comparacao;
  mem.pendentes.delete(lote.id);
  mem.versao += 1;
  return comparacao;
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
  if (!hasSupabaseConfig()) {
    if (isVercelRuntime()) {
      throw Object.assign(
        new Error('A conexão com o Supabase ainda precisa ser configurada na Vercel.'),
        { status: 503 }
      );
    }
    return memoryDatabase(acao, entrada);
  }
  const key = supabaseKey();
  if (key.startsWith('sb_publishable_')) throw databaseError('CHAVE');
  let url;
  try {
    const rpc = acao === 'detalhes' ? 'geiot_ocorrencia_detalhes' : 'geiot_portal';
    url = new URL('/rest/v1/rpc/' + rpc, supabaseUrl());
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
      body: JSON.stringify(acao === 'detalhes' ? { p_oid: entrada.oid } : { acao, entrada }),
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

function hasPainel002Schema(data) {
  return Boolean(
    data &&
    typeof data === 'object' &&
    typeof data.totalFiltrado === 'number' &&
    typeof data.pagina === 'number' &&
    typeof data.totalPaginas === 'number' &&
    Array.isArray(data.ocorrencias) &&
    data.graficos &&
    Array.isArray(data.graficos.porTipo) &&
    Array.isArray(data.graficos.porMotivo) &&
    Array.isArray(data.graficos.porSubtipo) &&
    data.graficos.proporcao &&
    data.opcoes &&
    Array.isArray(data.opcoes.tipos) &&
    Array.isArray(data.opcoes.statuses)
  );
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ erro: 'Método inválido.' });
  }
  try {
    if (isVercelRuntime()) {
      const missing = missingVercelConfig();
      if (missing.length > 0) {
        return res.status(503).json({
          erro: 'Configuração de produção ausente na Vercel: ' + missing.join(', ') + '.'
        });
      }
    }

    if (req.method === 'GET') {
      if (req.query.mapaControladores === '1') {
        if (!signedIn(req, controllersCookie)) return res.json({ autorizado: false });
        const mid = process.env.GEIOT_CONTROLADORES_MAP_ID;
        if (!mid || !/^[a-zA-Z0-9_-]+$/.test(mid)) {
          return res.status(503).json({ erro: 'Mapa de Controladores ainda não configurado.' });
        }
        return res.json({ autorizado: true, mapa: 'https://www.google.com/maps/d/embed?mid=' + mid });
      }
      if (req.query.sessao === '1') {
        return res.json({ autorizado: signedIn(req), versao: packageVersion });
      }
      const params = parsePainelParams(req.query);
      const data = await database('painel', params);
      if (!hasPainel002Schema(data)) {
        throw Object.assign(
          new Error('A migração supabase/002_indicadores.sql está pendente no Supabase conectado.'),
          { status: 502, code: 'MIGRACAO_002' }
        );
      }
      if (hasSupabaseConfig() && data.suportaFiltroOid !== true) {
        throw Object.assign(
          new Error('A migração supabase/004_filtro_oid.sql está pendente no Supabase conectado.'),
          { status: 502, code: 'MIGRACAO_004' }
        );
      }
      if (hasSupabaseConfig() && data.suportaBuscaGeral !== true) {
        throw Object.assign(
          new Error('A migração supabase/005_busca_endereco.sql está pendente no Supabase conectado.'),
          { status: 502, code: 'MIGRACAO_005' }
        );
      }
      if (hasSupabaseConfig() && data.suportaEncerramento !== true) {
        throw Object.assign(
          new Error('A migração supabase/007_data_encerramento.sql está pendente no Supabase conectado.'),
          { status: 502, code: 'MIGRACAO_007' }
        );
      }
      if (hasSupabaseConfig() && data.suportaHorario !== true) {
        throw Object.assign(
          new Error('A migração supabase/008_horario_filtro.sql está pendente no Supabase conectado.'),
          { status: 502, code: 'MIGRACAO_008' }
        );
      }
      const usesMultipleDimensions = ['tipo', 'subtipo', 'area', 'motivo']
        .some((key) => params[key + 'Valores']?.length > 1);
      if (hasSupabaseConfig() && usesMultipleDimensions && data.suportaFiltrosMultiplos !== true) {
        throw Object.assign(
          new Error('Execute supabase/009_filtros_multiplos.sql no Supabase para selecionar múltiplas opções.'),
          { status: 502, code: 'MIGRACAO_009' }
        );
      }
      return res.json({ ...data, versao: packageVersion });
    }
    const requestHost = req.headers['x-forwarded-host'] || req.headers.host;
    if (!req.headers['content-type']?.startsWith('application/json') ||
        (req.headers.origin && new URL(req.headers.origin).host !== requestHost)) {
      return res.status(403).json({ erro: 'Origem ou formato inválido.' });
    }
    const data = req.body ?? {};
    if (data.acao === 'login' || data.acao === 'loginControladores') {
      const controllers = data.acao === 'loginControladores';
      const password = controllers ? process.env.GEIOT_CONTROLADORES_PASSWORD : process.env.GEIOT_PASSWORD;
      if (!password) {
        return res.status(503).json({
          erro: controllers ? 'A senha de Controladores ainda não foi configurada.'
            : 'A senha de gestão (GEIOT_PASSWORD) precisa ser configurada no ambiente.'
        });
      }
      const forwarded = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local');
      const origem = createHmac('sha256', sessionSecret()).update(controllers ? 'controladores:' + forwarded : forwarded).digest('hex');
      if (!(await database('login', { origem }))) {
        return res.status(429).json({ erro: 'Limite de tentativas atingido. Tente novamente em 15 minutos.' });
      }
      if (typeof data.senha !== 'string' || !equal(data.senha, password)) {
        return res.status(401).json({ erro: 'Senha incorreta.' });
      }
      setSession(req, res, true, controllers ? controllersCookie : cookieName);
      return res.json({ autorizado: true });
    }
    if (data.acao === 'sair' || data.acao === 'sairControladores') {
      setSession(req, res, false, data.acao === 'sair' ? cookieName : controllersCookie);
      return res.json({ autorizado: false });
    }
    if (!signedIn(req)) return res.status(401).json({ erro: 'Entre na área de gestão.' });
    if (data.acao === 'detalhes') {
      if (typeof data.oid !== 'string' || !/^[1-9][0-9]{0,29}$/.test(data.oid)) {
        return res.status(400).json({ erro: 'OID inválido.' });
      }
      const { valores } = await database('detalhes', { oid: data.oid });
      if (!valores) return res.status(404).json({ erro: 'Ocorrência não encontrada.' });
      return res.json({ valores });
    }
    if (!allowedActions.has(data.acao) || !validInput(data.acao, data)) {
      return res.status(400).json({ erro: 'Dados de importação inválidos.' });
    }
    return res.json(await database(data.acao, data));
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ erro: error.message });
    if (error.status === 409) return res.status(409).json({ erro: error.message });
    if (error.status === 503) return res.status(503).json({ erro: error.message });
    if (error.status === 502 && error.code) {
      return res.status(502).json({ erro: error.message + ' (' + error.code + ')', codigo: error.code });
    }
    return res.status(502).json({ erro: 'Falha na comunicação com a base. Confira a configuração ou tente novamente.' });
  }
}
