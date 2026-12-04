import { parseReport } from './xls.js';

const byId = (id) => document.getElementById(id);
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
});
const numberFormat = new Intl.NumberFormat('pt-BR');
const formatDate = (value) => value ? dateFormat.format(new Date(value)) : '—';
let activeImport;
let busy = false;
let hasConflict = false;

async function request(acao, data = {}, query = '') {
  const options = acao ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ acao, ...data })
  } : {};
  const response = await fetch('/api/portal' + query, options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.erro), { status: response.status });
  return result;
}

function notice(id, message = '', error = false) {
  const target = byId(id);
  target.textContent = message;
  target.classList.toggle('error', error);
}

function fillTable(id, rows) {
  const elements = rows.map((row) => {
    const element = document.createElement('tr');
    for (const value of row) {
      const cell = element.insertCell();
      cell.textContent = value ?? '—';
    }
    return element;
  });
  byId(id).replaceChildren(...elements);
}

async function loadPanel() {
  try {
    const result = await request();
    byId('total').textContent = numberFormat.format(result.total);
    byId('updated').textContent = formatDate(result.atualizado);
    fillTable('occurrences', result.ocorrencias.map((record) =>
      [record.numero, formatDate(record.data), record.status, record.tipo, record.criador, record.acionador]));
    byId('metrics').hidden = false;
    byId('recent').hidden = !result.ocorrencias.length;
    notice('panel-status', result.total ? '' : 'Aguardando a primeira importação.');
  } catch (error) {
    notice('panel-status', error.message, true);
  }
}

function showAdmin(authorized) {
  byId('login').hidden = authorized;
  byId('admin').hidden = !authorized;
  if (!authorized) {
    byId('upload').reset();
    byId('history').replaceChildren();
    byId('preview').hidden = true;
    activeImport = undefined;
  }
}

async function loadHistory() {
  try {
    const rows = await request('historico');
    fillTable('history', rows.map((row) => [
      row.arquivo, formatDate(row.exportado_em), formatDate(row.aplicado_em),
      row.resumo.novos, row.resumo.alterados
    ]));
    notice('history-status', rows.length ? '' : 'Nenhuma importação confirmada.');
  } catch (error) {
    notice('history-status', error.message, true);
  }
}

async function route() {
  const admin = location.hash === '#envio';
  byId('indicadores').hidden = admin;
  byId('envio').hidden = !admin;
  for (const name of ['indicadores', 'envio']) byId('tab-' + name).removeAttribute('aria-current');
  byId('tab-' + (admin ? 'envio' : 'indicadores')).setAttribute('aria-current', 'page');
  if (!admin) return loadPanel();
  try {
    const session = await request(null, {}, '?sessao=1');
    showAdmin(session.autorizado);
    if (session.autorizado) await loadHistory();
  } catch (error) {
    notice('admin-status', error.message, true);
  }
}

function setBusy(value) {
  busy = value;
  byId('envio').querySelectorAll('button, input').forEach((control) => { control.disabled = value; });
  byId('apply').disabled = value || hasConflict;
}

async function run(operation) {
  if (busy) return;
  setBusy(true);
  notice('admin-status');
  try {
    await operation();
  } catch (error) {
    if (error.status === 401 && byId('login').hidden) showAdmin(false);
    notice('admin-status', error.message, true);
  } finally {
    setBusy(false);
  }
}

byId('login').addEventListener('submit', (event) => {
  event.preventDefault();
  const { senha } = event.currentTarget.elements;
  const password = senha.value;
  senha.value = '';
  run(async () => {
    await request('login', { senha: password });
    showAdmin(true);
    await loadHistory();
  });
});

byId('logout').addEventListener('click', () => run(async () => {
  await request('sair');
  showAdmin(false);
}));

const labels = {
  novos: 'Novas ocorrências',
  alterados: 'Ocorrências alteradas',
  status: 'Mudanças de status',
  finalizados: 'Passaram a Finalizado',
  deixaramFinalizado: 'Saíram de Finalizado',
  semAlteracao: 'Sem mudança no conteúdo',
  antigos: 'Divergências em exportação anterior',
  conflitos: 'Divergências com a mesma data de exportação'
};

function renderPreview(result) {
  const elements = Object.entries(labels).flatMap(([key, label]) => {
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = label;
    value.textContent = numberFormat.format(result[key]);
    return [term, value];
  });
  byId('comparison').replaceChildren(...elements);
  byId('preview').hidden = false;
  hasConflict = result.conflitos > 0;
  notice('admin-status', hasConflict ?
    'Confira a data e hora de exportação antes de enviar o relatório novamente.' : 'Prévia pronta.', hasConflict);
}

async function sendRows(id, rows) {
  const encoder = new TextEncoder();
  let batch = [];
  let bytes = 2;
  let sent = 0;
  async function send() {
    await request('lote', { id, linhas: batch });
    sent += batch.length;
    notice('admin-status', 'Registros enviados para comparação: ' + sent + ' de ' + rows.length + '.');
    batch = [];
    bytes = 2;
  }
  for (const row of rows) {
    const size = encoder.encode(JSON.stringify(row)).length + 1;
    if (batch.length === 250 || bytes + size > 900000) await send();
    batch.push(row);
    bytes += size;
  }
  if (batch.length) await send();
}

byId('upload').addEventListener('submit', (event) => {
  event.preventDefault();
  const { arquivo, exportado } = event.currentTarget.elements;
  const file = arquivo.files[0];
  const date = exportado.value + '-03:00';
  run(async () => {
    byId('preview').hidden = true;
    activeImport = undefined;
    if (!file || !/\.xls$/i.test(file.name)) throw new Error('Selecione o relatório original em .xls.');
    if (file.size > 100 * 1024 * 1024) throw new Error('Selecione um arquivo de até 100 MB.');
    notice('admin-status', 'Lendo o relatório…');
    const rows = parseReport(await file.arrayBuffer(), window.XLSX);
    const { id } = await request('iniciar', { arquivo: file.name, exportado: date, total: rows.length });
    await sendRows(id, rows);
    activeImport = id;
    renderPreview(await request('previa', { id }));
  });
});

byId('refresh').addEventListener('click', () => run(async () => {
  renderPreview(await request('previa', { id: activeImport }));
}));

byId('apply').addEventListener('click', () => run(async () => {
  const result = await request('confirmar', { id: activeImport });
  byId('preview').hidden = true;
  byId('upload').reset();
  activeImport = undefined;
  notice('admin-status', 'Importação concluída. Novos: ' + result.novos + ' · Alterados: ' + result.alterados + '.');
  await loadHistory();
}));

window.addEventListener('hashchange', route);
route();
