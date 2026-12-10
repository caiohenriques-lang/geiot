import { columns, parseReport } from './xls.js';
import { collectReportRows, printBulletin, printReport, reportCharts, reportTable } from './reports.js';

const byId = (id) => document.getElementById(id);
const SEM_INFORMACAO = '__SEM_INFORMACAO__';

const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo'
});
const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeZone: 'UTC'
});
const timeFormat = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo'
});
const numberFormat = new Intl.NumberFormat('pt-BR');
const percentFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const formatDate = (value) => (value ? dateFormat.format(new Date(value)) : '—');
const formatYmd = (ymd) => (ymd ? dayFormat.format(new Date(ymd + 'T00:00:00Z')) : '');

const VERSIONS = [
  {
    version: 'v0.3.12',
    date: '09/12/2026',
    isLatest: true,
    tag: 'Boletim GEIOT',
    changes: ['PDF de uma página com contagens por tipo e subtipo, recorte da consulta e ocorrências relevantes opcionais.']
  },
  {
    version: 'v0.3.11',
    date: '09/12/2026',
    tag: 'Filtros com seleção múltipla',
    changes: ['Tipo, subtipo, área de atuação e motivo de fechamento aceitam múltiplas opções.']
  },
  {
    version: 'v0.3.10',
    date: '09/12/2026',
    tag: 'Atalho APP DRO',
    changes: ['APP DRO disponível na navegação, ao lado de Radares GEAPI.']
  },
  {
    version: 'v0.3.9',
    date: '09/12/2026',
    tag: 'Atalho de envio no rodapé',
    changes: ['Envio de XLS disponível no rodapé, ao lado do controle de versões.']
  },
  {
    version: 'v0.3.8',
    date: '09/12/2026',
    tag: 'Atalho Radares GEAPI em verde-claro',
    changes: ['Destaque visual do botão Radares GEAPI na navegação.']
  },
  {
    version: 'v0.3.7',
    date: '09/12/2026',
    tag: 'Atalho Radares GEAPI',
    changes: ['Acesso ao portal de fiscalização eletrônica pela navegação do GEIOT.']
  },
  {
    version: 'v0.3.6',
    date: '09/12/2026',
    tag: 'Horários no filtro de data de criação',
    changes: ['Limites opcionais de horário no início e no fim do período, com aplicação nos resultados e no PDF.']
  },
  {
    version: 'v0.3.5',
    date: '04/12/2026',
    tag: 'Indicador de carregamento do painel',
    changes: ['Aviso central com animação discreta ao consultar os dados do painel.']
  },
  {
    version: 'v0.3.4',
    date: '04/12/2026',
    tag: 'Timbre e rodapé em todas as páginas do PDF',
    changes: ['Cabeçalho institucional, marcas e rodapé numerado em todas as páginas dos relatórios.']
  },
  {
    version: 'v0.3.3',
    date: '04/12/2026',
    tag: 'Gráficos na primeira página do PDF',
    changes: ['Quatro gráficos em uma grade de duas por duas no A4 horizontal, com a lista a partir da segunda página.']
  },
  {
    version: 'v0.3.2',
    date: '04/12/2026',
    tag: 'PDF institucional com os quatro gráficos',
    changes: ['Relatório de ocorrências no padrão GEAPI FE, com filtros, paginação e gráficos do mesmo recorte.']
  },
  {
    version: 'v0.3.1',
    date: '04/12/2026',
    tag: 'Data de encerramento das ocorrências',
    changes: ['Data de encerramento na lista e no PDF, com ordenação pelo cabeçalho.']
  },
  {
    version: 'v0.3.0',
    date: '04/12/2026',
    tag: 'Relatórios em PDF e ficha de ocorrência',
    changes: ['Lista e modal no padrão visual GEAPI FE, com exportação em PDF dos resultados filtrados e da ocorrência.']
  },
  {
    version: 'v0.2.9',
    date: '04/12/2026',
    tag: 'Pesquisa e Filtros no padrão GEAPI FE',
    changes: ['Faixa recolhível, campos compactos e busca geral em destaque.']
  },
  {
    version: 'v0.2.8',
    date: '04/12/2026',
    tag: 'Detalhes das ocorrências e tabela adaptável',
    changes: ['Etiquetas de status e área, modal da ocorrência e leitura sem rolagem lateral.']
  },
  {
    version: 'v0.2.7',
    date: '04/12/2026',
    tag: 'Busca geral e endereço das ocorrências',
    changes: ['Pesquisa pelos campos exibidos na tabela e inclusão da coluna Endereço, com ordenação.']
  },
  {
    version: 'v0.2.6',
    date: '04/12/2026',
    tag: 'Tabela mais compacta',
    changes: ['Motivo de fechamento e Usuário acionador em até duas linhas, com ajuste de tipografia e cores.']
  },
  {
    version: 'v0.2.5',
    date: '04/12/2026',
    tag: 'Tabela sem quebras de linha',
    changes: ['Cabeçalhos e valores em uma linha, com rolagem horizontal quando necessário.']
  },
  {
    version: 'v0.2.4',
    date: '04/12/2026',
    tag: 'Tela de acesso ao envio de XLS',
    changes: ['Cartão centralizado de acesso à gestão, com controle de visibilidade da senha e mensagens de erro mais claras.']
  },
  {
    version: 'v0.2.3',
    date: '04/12/2026',
    tag: 'Painel alinhado e tabela compacta',
    changes: [
      'Cartões de filtros e proporção com a mesma altura no desktop.',
      'Tabela com 15 ocorrências por página e Usuário acionador visível.'
    ]
  },
  {
    version: 'v0.2.2',
    date: '04/12/2026',
    tag: 'Busca por OID, painel compacto e ordenação',
    changes: [
      'Pesquisa por OID e ordenação por coluna antes da paginação.',
      'Painel de filtros e gráficos reorganizados, com tabela mais compacta.',
      'Subtítulo Indicadores do Sistema de Gerenciamento Operacional.'
    ]
  },
  {
    version: 'v0.2.0',
    date: '04/12/2026',
    tag: 'Filtros do Painel, Gráficos Interativos, Tabela Paginada e Identidade GEAPI FE',
    changes: [
      'Navegação superior no desktop e barra inferior no celular no padrão visual GEAPI FE, com cadeado de status de sessão no módulo Envio de XLS.',
      'Rodapé compacto com controle de versões, botão Atualizar com horário da última consulta bem-sucedida e crédito autoral.',
      'Modal de Controle de Versões GEIOT com histórico verificado, fechamento por Esc e retorno de foco.',
      'Filtros automáticos por período (horário de Belo Horizonte), tipo, subtipo dependente do tipo, múltiplos status, área de atuação e motivo de fechamento, com chips removíveis.',
      'Quatro gráficos interativos (tipo, motivo de fechamento, subtipo e proporção Finalizado vs. Em aberto com classificação explícita de status) acionáveis por clique e teclado.',
      'Tabela paginada com as 9 colunas públicas e filtragem/agregação integral no Supabase pela migração 002_indicadores.sql.'
    ]
  },
  {
    version: 'v0.1.3',
    date: '04/12/2026',
    isLatest: false,
    tag: 'Ícone GEIOT para Tela Inicial',
    changes: [
      'Adição dos ícones PWA 192x192 e 512x512 e configuração para instalação na tela inicial em Android e iOS.'
    ]
  },
  {
    version: 'v0.1.2',
    date: '04/12/2026',
    isLatest: false,
    tag: 'Identidade Visual GEIOT',
    changes: [
      'Aplicação da logomarca GEIOT no cabeçalho institucional e atualização do favicon do portal.'
    ]
  },
  {
    version: 'v0.1.1',
    date: '04/12/2026',
    isLatest: false,
    tag: 'Compatibilidade Supabase e Diagnóstico',
    changes: [
      'Suporte à chave secreta moderna do Supabase (SUPABASE_SECRET_KEY) e diagnóstico detalhado de conexão na Vercel.'
    ]
  },
  {
    version: 'v0.1.0',
    date: '04/12/2026',
    isLatest: false,
    tag: 'Inicialização do Portal GEIOT',
    changes: [
      'Criação do portal com painel inicial, esquema Supabase (001_portal.sql) e importação autenticada de relatórios XLS por OID com prévia, confirmação e histórico.'
    ]
  }
];

let activeImport;
let managementAuthorized = false;
let detailRequest = 0;
let activeExport = false;
let displayedPanelQuery = null;
let busy = false;
let hasConflict = false;
let panelLoading = false;
let panelLoadingTimer;
let pendingReload = false;
let searchDebounceTimer = null;
let lastFocusedBeforeModal = null;
let lastOptions = {
  tipos: [],
  subtipos: [],
  subtiposPorTipo: {},
  statuses: [],
  areas: [],
  motivos: []
};

const dimensionFilters = {
  tipo: { options: 'tipos', label: 'Tipo', empty: 'Todos os tipos' },
  subtipo: { options: 'subtipos', label: 'Subtipo', empty: 'Todos os subtipos' },
  area: { options: 'areas', label: 'Área', empty: 'Todas as áreas' },
  motivo: { options: 'motivos', label: 'Motivo', empty: 'Todos os motivos' },
};

const filters = {
  dataInicio: '',
  dataFim: '',
  horaInicio: '',
  horaFim: '',
  busca: '',
  tipo: [],
  subtipo: [],
  statuses: [],
  area: [],
  motivo: [],
  ordem: 'data',
  direcao: 'desc',
  pagina: 1
};

async function request(acao, data = {}, query = '') {
  const options = acao ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ acao, ...data })
  } : {};
  const response = await fetch('/api/portal' + query, options);
  const result = await response.json().catch(() => {
    throw Object.assign(
      new Error('O portal recebeu uma resposta inesperada do servidor. Tente novamente.'),
      { status: response.status }
    );
  });
  if (!response.ok) throw Object.assign(new Error(result?.erro || 'Erro na requisição.'), { status: response.status, code: result?.codigo });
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
    for (const value of row) element.insertCell().textContent = value ?? '—';
    return element;
  });
  byId(id).replaceChildren(...elements);
}

const occurrenceColumns = [
  ['oid', 'OID', 18], ['numero', '#', 0], ['data', 'Data de criação', 8],
  ['encerramento', 'Data de encerramento', 9],
  ['tipo', 'Tipo', 2], ['subtipo', 'Subtipo', 3], ['endereco', 'Endereço', 4],
  ['status', 'Status', 1], ['area', 'Área de atuação', 5],
  ['motivo', 'Motivo de fechamento', 15], ['acionador', 'Usuário acionador', 11]
];

function occurrenceValue(key, value) {
  return (key === 'data' || key === 'encerramento') && value && Number.isFinite(Date.parse(value)) ? formatDate(value) : value;
}

function fillOccurrenceRows(rows) {
  const elements = rows.map((record) => {
    const row = document.createElement('tr');
    row.setAttribute('role', 'row');
    for (const [key, label] of occurrenceColumns) {
      const cell = row.insertCell();
      cell.setAttribute('role', 'cell');
      cell.dataset.label = label;
      const value = occurrenceValue(key, record[key]);
      const element = document.createElement(key === 'oid' ? 'button' : 'span');
      element.className = 'occurrence-cell-value';
      element.textContent = value || '—';
      if (value) element.title = value;
      if (key === 'oid') {
        element.type = 'button';
        element.classList.add('occurrence-open');
        element.setAttribute('aria-label', 'Abrir detalhes do OID ' + value);
      } else if (value && key === 'area') {
        element.classList.add('occurrence-badge', 'badge-area');
      } else if (value && key === 'status') {
        const status = value.trim().toLowerCase();
        const badge = status === 'finalizado' ? 'badge-done'
          : status === 'executando' ? 'badge-open'
          : status === 'cancelado' ? 'badge-cancelled' : 'badge-area';
        element.classList.add('occurrence-badge', badge);
      }
      cell.append(element);
    }
    row.addEventListener('click', () => openOccurrence(record, row.querySelector('button')));
    return row;
  });
  byId('occurrences').replaceChildren(...elements);
}

const detailGroups = [
  ['Identificação e situação', [18, 0, 1, 2, 3, 14, 15]],
  ['Localização e área de atuação', [4, 5, 6]],
  ['Datas e responsáveis', [8, 9, 10, 11, 12, 13]],
  ['Descrição e históricos', [7, 16, 17]]
];

function renderOccurrenceFields(fields) {
  const values = new Map(fields);
  const sections = detailGroups.flatMap(([title, indexes]) => {
    const available = indexes.filter((index) => values.has(index));
    if (!available.length) return [];
    const section = document.createElement('section');
    section.className = 'occurrence-detail-section';
    const heading = document.createElement('h3');
    heading.textContent = title;
    const list = document.createElement('dl');
    for (const index of available) {
      const item = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = index === 18 ? 'OID' : index === 9 ? 'Data de encerramento' : columns[index];
      description.textContent = values.get(index) || '—';
      item.append(term, description);
      list.append(item);
    }
    section.append(heading, list);
    return [section];
  });
  byId('occurrence-fields').replaceChildren(...sections);
}

async function openOccurrence(record, trigger) {
  const dialog = byId('occurrence-details');
  const requestId = ++detailRequest;
  byId('occurrence-title').textContent = 'Ocorrência ' + (record.numero || record.oid);
  byId('occurrence-subtitle').textContent = [record.oid && 'OID ' + record.oid, record.status].filter(Boolean).join(' · ');
  renderOccurrenceFields(occurrenceColumns.map(([key, , index]) => [index, occurrenceValue(key, record[key])]));
  byId('export-occurrence').disabled = managementAuthorized;
  byId('occurrence-login').hidden = managementAuthorized;
  notice('occurrence-note', managementAuthorized ? 'Carregando os 19 campos…' : '');
  dialog.showModal();
  dialog.addEventListener('close', () => {
    detailRequest++;
    byId('occurrence-fields').replaceChildren();
    if (trigger?.isConnected && !byId('indicadores').hidden) trigger.focus();
  }, { once: true });
  if (!managementAuthorized) return;

  try {
    const { valores } = await request('detalhes', { oid: record.oid });
    if (!dialog.open || requestId !== detailRequest) return;
    if (!Array.isArray(valores) || valores.length !== columns.length) {
      throw new Error('Os detalhes completos desta ocorrência estão indisponíveis.');
    }
    const dates = new Set([8, 9, 12]);
    renderOccurrenceFields(columns.map((_, i) => [
      i,
      dates.has(i) ? occurrenceValue('data', valores[i]) : valores[i]
    ]));
    byId('export-occurrence').disabled = false;
    notice('occurrence-note');
  } catch (error) {
    if (!dialog.open || requestId !== detailRequest) return;
    byId('export-occurrence').disabled = false;
    if (error.status === 401) {
      updateLockUI(false);
      byId('occurrence-login').hidden = false;
      notice('occurrence-note', 'Sua sessão de gestão expirou. Entre novamente para ver todos os campos.', true);
    } else {
      notice('occurrence-note', error.message, true);
    }
  }
}

byId('occurrence-login').addEventListener('click', () => byId('occurrence-details').close());

byId('export-occurrence').addEventListener('click', async () => {
  const content = byId('occurrence-fields').cloneNode(true);
  content.removeAttribute('id');
  try {
    await printReport(byId('occurrence-title').textContent, byId('occurrence-subtitle').textContent, content);
  } catch {
    notice('occurrence-note', 'Não foi possível abrir a impressão do PDF.', true);
  }
});

function describeReportFilters(query) {
  const params = new URLSearchParams(query);
  const filterLabels = {
    busca: 'Busca', dataInicio: 'Data inicial', dataFim: 'Data final', tipo: 'Tipo', subtipo: 'Subtipo',
    status: 'Status', area: 'Área de atuação', motivo: 'Motivo de fechamento', oid: 'OID'
  };
  const active = Object.entries(filterLabels).flatMap(([key, label]) => {
    const values = params.getAll(key);
    if (!values.length) return [];
    const labels = values.map((value) => key === 'dataInicio' || key === 'dataFim'
      ? [formatYmd(value), params.get(key === 'dataInicio' ? 'horaInicio' : 'horaFim')].filter(Boolean).join(' ') : value === SEM_INFORMACAO ? 'Sem informação' : value);
    return [label + ': ' + labels.join(', ')];
  });
  return active.join(' · ') || 'Sem filtros';
}

byId('export-occurrences').addEventListener('click', async (event) => {
  if (activeExport || displayedPanelQuery === null) return;
  const button = event.currentTarget;
  const query = displayedPanelQuery;
  activeExport = true;
  button.disabled = true;
  byId('export-bulletin').disabled = true;
  notice('export-occurrences-status', 'Preparando PDF…');
  try {
    const { rows, charts } = await collectReportRows((params) => request(null, {}, params), query);
    if (!rows.length) {
      notice('export-occurrences-status', 'Não há ocorrências para exportar.');
      return;
    }
    const content = document.createElement('div');
    content.append(reportCharts(charts || {}),
      reportTable(occurrenceColumns.map(([, label]) => label),
        rows.map((record) => occurrenceColumns.map(([key]) => occurrenceValue(key, record[key])))));
    await printReport('Relatório de ocorrências', 'Total de registros: ' + numberFormat.format(rows.length),
      content, true, 'Filtros: ' + describeReportFilters(query));
    notice('export-occurrences-status');
  } catch (error) {
    notice('export-occurrences-status', error.message || 'Não foi possível exportar o PDF.', true);
  } finally {
    activeExport = false;
    button.disabled = displayedPanelQuery === null || byId('table-scroll').hidden;
    byId('export-bulletin').disabled = button.disabled;
  }
});


const bulletinDialog = byId('bulletin-dialog');
const bulletinForm = byId('bulletin-form');
const bulletinNotes = byId('bulletin-notes');
let bulletinQuery;

function syncBulletinNotes() {
  const include = bulletinForm.elements['include-relevant'].value === 'yes';
  byId('bulletin-notes-wrap').hidden = !include;
  bulletinNotes.disabled = !include;
  bulletinNotes.required = include;
  if (include) bulletinNotes.focus();
}

byId('export-bulletin').addEventListener('click', () => {
  if (activeExport || displayedPanelQuery === null) return;
  bulletinQuery = displayedPanelQuery;
  bulletinForm.reset();
  syncBulletinNotes();
  bulletinDialog.showModal();
});
bulletinForm.addEventListener('change', (event) => {
  if (event.target.name === 'include-relevant') syncBulletinNotes();
});
byId('bulletin-cancel').addEventListener('click', () => bulletinDialog.close());
bulletinForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (activeExport) return;
  const notes = bulletinNotes.disabled ? '' : bulletinNotes.value.trim();
  if (!bulletinNotes.disabled && !notes) {
    bulletinNotes.value = '';
    bulletinNotes.reportValidity();
    return;
  }
  const query = bulletinQuery;
  bulletinDialog.close();
  activeExport = true;
  byId('export-bulletin').disabled = true;
  byId('export-occurrences').disabled = true;
  notice('export-occurrences-status', 'Preparando Boletim GEIOT…');
  try {
    const { rows } = await collectReportRows((params) => request(null, {}, params), query);
    if (!rows.length) {
      notice('export-occurrences-status', 'Não há ocorrências para o boletim.');
      return;
    }
    await printBulletin(rows, describeReportFilters(query), notes, query);
    notice('export-occurrences-status');
  } catch (error) {
    notice('export-occurrences-status', error.message || 'Não foi possível gerar o boletim.', true);
  } finally {
    activeExport = false;
    const unavailable = displayedPanelQuery === null || byId('table-scroll').hidden;
    byId('export-bulletin').disabled = unavailable;
    byId('export-occurrences').disabled = unavailable;
  }
});

function updateLockUI(authorized) {
  managementAuthorized = authorized;
  const lockWrap = byId('envio-lock');
  const closedIcon = byId('envio-lock-closed');
  const openIcon = byId('envio-lock-open');
  lockWrap.classList.toggle('is-unlocked', authorized);
  closedIcon.toggleAttribute('hidden', authorized);
  openIcon.toggleAttribute('hidden', !authorized);
  const label = authorized ? 'Sessão de gestão autorizada' : 'Área protegida por senha';
  lockWrap.title = label;
  lockWrap.setAttribute('aria-label', label);
}

async function refreshSessionBadge() {
  try {
    const session = await request(null, {}, '?sessao=1');
    updateLockUI(Boolean(session.autorizado));
    if (session.versao) byId('app-version').textContent = 'v' + session.versao;
    return Boolean(session.autorizado);
  } catch {
    updateLockUI(false);
    return false;
  }
}

function buildPanelQuery() {
  const params = new URLSearchParams();
  if (filters.dataInicio) params.set('dataInicio', filters.dataInicio);
  if (filters.dataFim) params.set('dataFim', filters.dataFim);
  if (filters.horaInicio) params.set('horaInicio', filters.horaInicio);
  if (filters.horaFim) params.set('horaFim', filters.horaFim);
  if (filters.busca) params.set('busca', filters.busca);
  for (const key of Object.keys(dimensionFilters)) {
    for (const value of filters[key]) params.append(key, value);
  }
  for (const st of filters.statuses) {
    params.append('status', st);
  }
  params.set('ordem', filters.ordem);
  params.set('direcao', filters.direcao);
  params.set('pagina', String(filters.pagina));
  params.set('tamanho', '15');
  const qs = params.toString();
  return qs ? '?' + qs : '';
}

function validateDates() {
  const errorEl = byId('filter-date-error');
  if (filters.dataInicio && filters.dataFim && (filters.dataInicio + (filters.horaInicio || '00:00')) > (filters.dataFim + (filters.horaFim || '23:59'))) {
    errorEl.textContent = 'O início do período não pode ser posterior ao fim.';
    errorEl.hidden = false;
    return false;
  }
  errorEl.textContent = '';
  errorEl.hidden = true;
  return true;
}

function getAvailableSubtypes() {
  const subtypes = lastOptions.subtipos || [];
  if (!filters.tipo.length) return subtypes;
  const compatible = new Set(filters.tipo.flatMap((type) =>
    (lastOptions.subtiposPorTipo?.[type] || []).map((item) => item.valor)
  ));
  return subtypes.filter((item) => compatible.has(item.valor));
}

function renderDimensionFilters() {
  for (const [key, config] of Object.entries(dimensionFilters)) {
    const items = key === 'subtipo' ? getAvailableSubtypes() : lastOptions[config.options] || [];
    const available = new Set(items.map((item) => item.valor));
    filters[key] = filters[key].filter((value) => available.has(value));
    const count = filters[key].length;
    byId('filter-' + key + '-summary').textContent = count ? count + ' selecionado(s)' : config.empty;

    const container = byId('filter-' + key).querySelector('.filter-choice-options');
    const signature = JSON.stringify(items);
    if (container.dataset.options !== signature) {
      container.dataset.options = signature;
      const options = items.map((item) => {
        const label = document.createElement('label');
        label.className = 'checkbox-item';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = item.valor;
        input.addEventListener('change', () => toggleDimension(key, item.valor));
        const text = document.createElement('span');
        text.textContent = item.label;
        label.append(input, text);
        return label;
      });
      if (!options.length) {
        const empty = document.createElement('span');
        empty.textContent = 'Nenhuma opção disponível.';
        options.push(empty);
      }
      container.replaceChildren(...options);
    }
    for (const input of container.querySelectorAll('input')) {
      input.checked = filters[key].includes(input.value);
    }
  }
}

function toggleDimension(key, value) {
  filters[key] = filters[key].includes(value)
    ? filters[key].filter((selected) => selected !== value)
    : [...filters[key], value];
  renderDimensionFilters();
  renderActiveChips();
  filters.pagina = 1;
  loadPanel();
}

function renderStatusCheckboxes(items) {
  const container = byId('filter-status-list');
  const selected = new Set(filters.statuses);
  if (!items || !items.length) {
    const span = document.createElement('span');
    span.className = 'filters-hint';
    span.textContent = 'Nenhum status disponível na base.';
    container.replaceChildren(span);
    return;
  }

  const elements = items.map((item) => {
    const label = document.createElement('label');
    label.className = 'checkbox-item';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = item.valor;
    input.checked = selected.has(item.valor);
    input.addEventListener('change', () => {
      if (input.checked) {
        if (!filters.statuses.includes(item.valor)) filters.statuses.push(item.valor);
      } else {
        filters.statuses = filters.statuses.filter((v) => v !== item.valor);
      }
      filters.pagina = 1;
      loadPanel();
    });
    const text = document.createElement('span');
    text.textContent = item.label;
    label.append(input, text);
    return label;
  });
  container.replaceChildren(...elements);
}

function renderFilterOptions(opcoes) {
  if (!opcoes) return;
  lastOptions = opcoes;

  renderDimensionFilters();

  const validStatusValues = new Set((opcoes.statuses || []).map((s) => s.valor));
  filters.statuses = filters.statuses.filter((s) => validStatusValues.has(s));
  renderStatusCheckboxes(opcoes.statuses);
}

function optionLabel(list, valor) {
  if (valor === SEM_INFORMACAO) return 'Sem informação';
  const match = (list || []).find((item) => item.valor === valor);
  return match ? match.label : valor;
}

function hasActiveFilters() {
  return Boolean(
    filters.dataInicio ||
    filters.dataFim ||
    filters.busca ||
    filters.tipo.length ||
    filters.subtipo.length ||
    filters.statuses.length ||
    filters.area.length ||
    filters.motivo.length
  );
}

function renderActiveChips() {
  const chips = [];

  if (filters.dataInicio) {
    chips.push({
      label: 'Data inicial: ' + formatYmd(filters.dataInicio) + (filters.horaInicio ? ' às ' + filters.horaInicio : ''),
      remove: () => {
        byId('filter-date-start').value = '';
        syncDateBoundary('start');
      }
    });
  }
  if (filters.dataFim) {
    chips.push({
      label: 'Data final: ' + formatYmd(filters.dataFim) + (filters.horaFim ? ' às ' + filters.horaFim : ''),
      remove: () => {
        byId('filter-date-end').value = '';
        syncDateBoundary('end');
      }
    });
  }
  if (filters.busca) {
    chips.push({
      label: 'Busca: ' + filters.busca,
      remove: () => {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
        filters.busca = '';
        byId('filter-search').value = '';
      }
    });
  }
  for (const st of filters.statuses) {
    chips.push({
      label: 'Status: ' + optionLabel(lastOptions.statuses, st),
      remove: () => {
        filters.statuses = filters.statuses.filter((v) => v !== st);
      }
    });
  }

  for (const [key, config] of Object.entries(dimensionFilters)) {
    for (const value of filters[key]) {
      chips.push({
        label: config.label + ': ' + optionLabel(lastOptions[config.options], value),
        remove: () => {
          filters[key] = filters[key].filter((selected) => selected !== value);
          renderDimensionFilters();
        }
      });
    }
  }

  byId('clear-filters').disabled = chips.length === 0;
  const container = byId('active-filters');
  const wrap = byId('active-chips');
  if (!chips.length) {
    container.hidden = true;
    wrap.replaceChildren();
    return;
  }

  const elements = chips.map((chip) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-chip';
    btn.setAttribute('aria-label', 'Remover filtro ' + chip.label);
    const labelSpan = document.createElement('span');
    labelSpan.textContent = chip.label;
    const xSpan = document.createElement('span');
    xSpan.className = 'filter-chip-x';
    xSpan.setAttribute('aria-hidden', 'true');
    xSpan.textContent = '×';
    btn.append(labelSpan, xSpan);
    btn.addEventListener('click', () => {
      chip.remove();
      validateDates();
      filters.pagina = 1;
      loadPanel();
    });
    return btn;
  });
  wrap.replaceChildren(...elements);
  container.hidden = false;
}

function renderBarChart(containerId, items, activeValues, variantClass, onSelect) {
  const container = byId(containerId);
  if (!items || !items.length) {
    const empty = document.createElement('p');
    empty.className = 'chart-empty';
    empty.textContent = 'Sem ocorrências para exibir neste gráfico.';
    container.replaceChildren(empty);
    return;
  }

  const maxTotal = Math.max(...items.map((item) => item.total), 1);
  const elements = items.map((item) => {
    const isActive = activeValues.includes(item.valor);
    const isDimmed = activeValues.length > 0 && !isActive;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chart-bar-btn ' + variantClass +
      (isActive ? ' is-active' : '') +
      (isDimmed ? ' is-dimmed' : '');
    btn.setAttribute('aria-pressed', String(isActive));

    const meta = document.createElement('div');
    meta.className = 'chart-bar-meta';

    const label = document.createElement('span');
    label.className = 'chart-bar-label';
    label.textContent = item.label;
    label.title = item.label;

    const count = document.createElement('span');
    count.className = 'chart-bar-count';
    count.textContent = numberFormat.format(item.total);

    meta.append(label, count);

    const track = document.createElement('div');
    track.className = 'chart-bar-track';

    const fill = document.createElement('div');
    fill.className = 'chart-bar-fill';
    fill.style.width = Math.max(2, Math.round((item.total / maxTotal) * 100)) + '%';

    track.append(fill);
    btn.append(meta, track);
    btn.addEventListener('click', () => onSelect(item.valor));
    return btn;
  });
  container.replaceChildren(...elements);
}

function arraysEqualAsSets(a, b) {
  if (!a.length || a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((v) => setA.has(v));
}

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function renderProportionChart(proporcao) {
  const container = byId('chart-proporcao');
  const finalizado = Number(proporcao?.finalizado || 0);
  const emAberto = Number(proporcao?.emAberto || 0);
  const excluidos = Number(proporcao?.excluidos || 0);
  const denominador = finalizado + emAberto;

  const pctFinalizado = denominador > 0 ? (finalizado / denominador) * 100 : 0;
  const pctEmAberto = denominador > 0 ? (emAberto / denominador) * 100 : 0;

  const finalizadoValues = (lastOptions.statuses || [])
    .filter((s) => s.categoria === 'finalizado')
    .map((s) => s.valor);
  const emAbertoValues = (lastOptions.statuses || [])
    .filter((s) => s.categoria === 'em_aberto')
    .map((s) => s.valor);

  const isFinalizadoActive = arraysEqualAsSets(filters.statuses, finalizadoValues);
  const isEmAbertoActive = arraysEqualAsSets(filters.statuses, emAbertoValues);

  const toggleCategory = (targetValues, isCurrentlyActive) => {
    if (!targetValues.length) return;
    filters.statuses = isCurrentlyActive ? [] : [...targetValues];
    filters.pagina = 1;
    loadPanel();
  };

  const layout = document.createElement('div');
  layout.className = 'proportion-layout';

  // Donut SVG
  const svg = createSvgElement('svg', {
    viewBox: '0 0 120 120',
    class: 'donut-svg',
    role: 'img',
    'aria-label': 'Gráfico de proporção entre Finalizado e Em aberto'
  });
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  svg.append(createSvgElement('circle', {
    cx: 60,
    cy: 60,
    r: radius,
    fill: 'none',
    stroke: '#f1f5f9',
    'stroke-width': 16
  }));

  if (denominador > 0) {
    const finLen = (finalizado / denominador) * circumference;
    const abertoLen = (emAberto / denominador) * circumference;

    if (finalizado > 0) {
      const sliceFin = createSvgElement('circle', {
        cx: 60,
        cy: 60,
        r: radius,
        fill: 'none',
        stroke: isFinalizadoActive ? '#4E9A7A' : '#8EC5AD',
        'stroke-width': isFinalizadoActive ? 19 : 16,
        'stroke-dasharray': `${finLen} ${circumference}`,
        transform: 'rotate(-90 60 60)',
        class: 'donut-slice',
        opacity: isEmAbertoActive ? 0.45 : 1
      });
      sliceFin.addEventListener('click', () => toggleCategory(finalizadoValues, isFinalizadoActive));
      svg.append(sliceFin);
    }

    if (emAberto > 0) {
      const sliceAberto = createSvgElement('circle', {
        cx: 60,
        cy: 60,
        r: radius,
        fill: 'none',
        stroke: isEmAbertoActive ? '#C98B2B' : '#E7BF7D',
        'stroke-width': isEmAbertoActive ? 19 : 16,
        'stroke-dasharray': `${abertoLen} ${circumference}`,
        'stroke-dashoffset': String(-finLen),
        transform: 'rotate(-90 60 60)',
        class: 'donut-slice',
        opacity: isFinalizadoActive ? 0.45 : 1
      });
      sliceAberto.addEventListener('click', () => toggleCategory(emAbertoValues, isEmAbertoActive));
      svg.append(sliceAberto);
    }
  }

  const centerValue = createSvgElement('text', {
    x: 60,
    y: 57,
    'text-anchor': 'middle',
    fill: '#1e293b',
    'font-size': '18',
    'font-weight': '700'
  });
  centerValue.textContent = numberFormat.format(denominador);

  const centerSub = createSvgElement('text', {
    x: 60,
    y: 72,
    'text-anchor': 'middle',
    fill: '#64748b',
    'font-size': '10.5',
    'font-weight': '600'
  });
  centerSub.textContent = 'na base';
  svg.append(centerValue, centerSub);

  const itemsWrap = document.createElement('div');
  itemsWrap.className = 'proportion-items';

  const makePropButton = (label, count, pct, variantClass, dotClass, isActive, values) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'prop-btn ' + variantClass + (isActive ? ' is-active' : '');
    btn.disabled = values.length === 0;
    btn.setAttribute('aria-pressed', String(isActive));

    const left = document.createElement('span');
    left.className = 'prop-name';
    const dot = document.createElement('span');
    dot.className = 'prop-dot ' + dotClass;
    const text = document.createElement('span');
    text.textContent = label;
    left.append(dot, text);

    const right = document.createElement('span');
    right.className = 'prop-value';
    right.textContent = `${numberFormat.format(count)} (${percentFormat.format(pct)}%)`;

    btn.append(left, right);
    btn.addEventListener('click', () => toggleCategory(values, isActive));
    return btn;
  };

  itemsWrap.append(
    makePropButton('Finalizado', finalizado, pctFinalizado, 'prop-btn-finalizado', 'prop-dot-finalizado', isFinalizadoActive, finalizadoValues),
    makePropButton('Em aberto', emAberto, pctEmAberto, 'prop-btn-aberto', 'prop-dot-aberto', isEmAbertoActive, emAbertoValues)
  );

  layout.append(svg, itemsWrap);

  const footnote = document.createElement('div');
  footnote.className = 'proportion-footnote';

  const denomNote = document.createElement('span');
  denomNote.textContent = `Denominador dos percentuais: ${numberFormat.format(denominador)} ocorrência(s) (Finalizado + Em aberto).`;

  const exclNote = document.createElement('span');
  exclNote.textContent = `Excluídas do cálculo: ${numberFormat.format(excluidos)} ocorrência(s) (Cancelado, vazios ou não classificados).`;

  footnote.append(denomNote, exclNote);
  container.replaceChildren(layout, footnote);
}

function renderCharts(graficos) {
  renderBarChart(
    'chart-tipo',
    graficos?.porTipo || [],
    filters.tipo,
    'is-tipo',
    (valor) => toggleDimension('tipo', valor)
  );

  renderBarChart(
    'chart-motivo',
    graficos?.porMotivo || [],
    filters.motivo,
    'is-motivo',
    (valor) => toggleDimension('motivo', valor)
  );

  renderBarChart(
    'chart-subtipo',
    graficos?.porSubtipo || [],
    filters.subtipo,
    'is-subtipo',
    (valor) => toggleDimension('subtipo', valor)
  );

  renderProportionChart(graficos?.proporcao);
}

function renderSortHeaders() {
  document.querySelectorAll('#recent th .sort-btn').forEach((btn) => {
    const col = btn.dataset.sort;
    const isActive = col === filters.ordem;
    const th = btn.closest('th');
    if (th) {
      th.setAttribute('aria-sort', isActive ? (filters.direcao === 'asc' ? 'ascending' : 'descending') : 'none');
    }
    btn.classList.toggle('is-active', isActive);
    btn.title = isActive
      ? (filters.direcao === 'asc' ? 'Ordenado em ordem crescente (clique para inverter)' : 'Ordenado em ordem decrescente (clique para inverter)')
      : 'Ordenar por esta coluna';

    const iconWrap = btn.querySelector('.sort-icon');
    if (!iconWrap) return;
    if (!isActive) {
      iconWrap.replaceChildren();
      return;
    }

    const svg = createSvgElement('svg', {
      viewBox: '0 0 12 12',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.8',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
    const path = createSvgElement('path', {
      d: filters.direcao === 'asc' ? 'M3 7.5L6 4.5L9 7.5' : 'M3 4.5L6 7.5L9 4.5'
    });
    svg.append(path);
    iconWrap.replaceChildren(svg);
  });
}

const mobileSort = byId('mobile-sort-field');
for (const [key, label] of occurrenceColumns) mobileSort.add(new Option(label, key));
mobileSort.addEventListener('change', () => {
  byId('recent').querySelector('[data-sort="' + mobileSort.value + '"]').click();
});
byId('mobile-sort-direction').addEventListener('click', () => {
  byId('recent').querySelector('[data-sort="' + filters.ordem + '"]').click();
});

function renderOccurrencesTable(result) {
  const totalBase = Number(result.total || 0);
  const totalFiltrado = Number(result.totalFiltrado ?? totalBase);
  const rows = result.ocorrencias || [];
  const pagina = Number(result.pagina || 1);
  const tamanhoPagina = Number(result.tamanhoPagina || 15);
  const totalPaginas = Number(result.totalPaginas || 1);

  renderSortHeaders();
  byId('mobile-sort-field').value = filters.ordem;
  byId('mobile-sort-direction').textContent = filters.direcao === 'asc' ? 'Crescente ↑' : 'Decrescente ↓';

  byId('results-summary').textContent =
    `${numberFormat.format(totalFiltrado)} ${totalFiltrado === 1 ? 'ocorrência encontrada' : 'ocorrências encontradas'}`;

  byId('export-occurrences').disabled = activeExport || !rows.length;
  byId('export-bulletin').disabled = activeExport || !rows.length;
  const emptyEl = byId('table-empty');
  const scrollEl = byId('table-scroll');
  const paginationEl = byId('pagination');

  byId('mobile-sort-field').parentElement.hidden = !rows.length;
  if (!rows.length) {
    scrollEl.hidden = true;
    paginationEl.hidden = true;
    emptyEl.hidden = false;
    emptyEl.textContent = totalBase === 0
      ? 'Aguardando a primeira importação de relatório XLS.'
      : 'Nenhuma ocorrência encontrada para os filtros selecionados.';
    byId('occurrences').replaceChildren();
    return;
  }

  emptyEl.hidden = true;
  scrollEl.hidden = false;

  fillOccurrenceRows(rows);

  const startItem = (pagina - 1) * tamanhoPagina + 1;
  const endItem = Math.min(totalFiltrado, startItem + rows.length - 1);
  byId('pagination-range').textContent =
    `Mostrando ${numberFormat.format(startItem)}–${numberFormat.format(endItem)} de ${numberFormat.format(totalFiltrado)}`;
  byId('page-info').textContent = `Página ${numberFormat.format(pagina)} de ${numberFormat.format(totalPaginas)}`;

  byId('page-first').disabled = pagina <= 1;
  byId('page-prev').disabled = pagina <= 1;
  byId('page-next').disabled = pagina >= totalPaginas;
  byId('page-last').disabled = pagina >= totalPaginas;
  byId('page-last').dataset.targetPage = String(totalPaginas);
  paginationEl.hidden = false;
}

function showPanelLoading(loading) {
  const indicator = byId('panel-loading');
  clearTimeout(panelLoadingTimer);
  for (const id of ['top-dashboard-row', 'charts-grid', 'recent']) {
    byId(id).setAttribute('aria-busy', String(loading));
  }
  if (!loading) {
    indicator.hidden = true;
  } else if (displayedPanelQuery === null) {
    indicator.hidden = false;
  } else {
    panelLoadingTimer = setTimeout(() => { indicator.hidden = false; }, 160);
  }
}

async function loadPanel() {
  if (!validateDates()) return;
  if (panelLoading) {
    pendingReload = true;
    return;
  }
  panelLoading = true;
  pendingReload = false;

  byId('panel-error').hidden = true;
  showPanelLoading(true);
  byId('refresh-panel-btn').disabled = true;
  byId('refresh-panel-icon').classList.add('is-spinning');
  notice('panel-status');

  try {
    const query = buildPanelQuery();
    const result = await request(null, {}, query);
    if (result.versao) byId('app-version').textContent = 'v' + result.versao;
    byId('last-query-time').textContent = `(${timeFormat.format(new Date())})`;

    if (result.ordenacao?.ordem) filters.ordem = result.ordenacao.ordem;
    if (result.ordenacao?.direcao) filters.direcao = result.ordenacao.direcao;

    const totalBase = Number(result.total || 0);
    const totalFiltrado = Number(result.totalFiltrado ?? totalBase);
    byId('total').textContent = numberFormat.format(totalBase);
    byId('total-filtered').textContent = numberFormat.format(totalFiltrado);
    byId('updated').textContent = formatDate(result.atualizado);

    renderFilterOptions(result.opcoes);
    renderActiveChips();
    renderCharts(result.graficos);
    displayedPanelQuery = query;
    renderOccurrencesTable(result);

    byId('top-dashboard-row').hidden = false;
    byId('proportion-card').hidden = false;
    byId('charts-grid').hidden = false;
    byId('recent').hidden = false;

    if (!pendingReload) filters.pagina = Number(result.pagina || 1);
    notice('panel-status', totalBase ? '' : 'Aguardando a primeira importação.');
  } catch (error) {
    notice('panel-status', '', false);
    byId('top-dashboard-row').hidden = error.code !== 'MIGRACAO_009';
    byId('proportion-card').hidden = true;
    byId('charts-grid').hidden = true;
    byId('recent').hidden = true;
    byId('panel-error-text').textContent = error.message || 'Falha ao carregar os indicadores.';
    byId('panel-error').hidden = false;
  } finally {
    panelLoading = false;
    showPanelLoading(false);
    byId('refresh-panel-btn').disabled = false;
    byId('refresh-panel-icon').classList.remove('is-spinning');
    if (pendingReload) {
      pendingReload = false;
      loadPanel();
    }
  }
}

function showAdmin(authorized) {
  updateLockUI(authorized);
  byId('login').hidden = authorized;
  byId('envio-heading').hidden = !authorized;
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

function showControllers(map) {
  const frame = byId('controladores-iframe');
  if (map) frame.src = map;
  else frame.removeAttribute('src');
  byId('controladores-mapa').hidden = !map;
  byId('controladores-login').hidden = Boolean(map);
}

function updateControllersLock(authorized) {
  const lock = byId('controladores-lock');
  lock.classList.toggle('is-unlocked', authorized);
  byId('controladores-lock-closed').toggleAttribute('hidden', authorized);
  byId('controladores-lock-open').toggleAttribute('hidden', !authorized);
  const status = authorized ? 'Acesso liberado' : 'Área protegida por senha';
  lock.title = status;
  byId('tab-controladores').setAttribute('aria-label', 'Controladores — ' + status);
}

async function loadControllers() {
  const { autorizado, mapa } = await request(null, {}, '?mapaControladores=1');
  updateControllersLock(Boolean(autorizado));
  if (location.hash === '#controladores') showControllers(mapa);
}

byId('controladores-login').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  notice('controladores-status');
  try {
    await request('loginControladores', { senha: form.elements.senha.value });
    await loadControllers();
  } catch (error) {
    notice('controladores-status', error.message, true);
  } finally {
    form.reset();
    setPasswordVisibility(false, 'controladores-toggle-password');
    button.disabled = false;
  }
});

byId('controladores-sair').addEventListener('click', async () => {
  showControllers();
  try {
    await request('sairControladores');
    updateControllersLock(false);
    notice('controladores-status');
  } catch (error) {
    notice('controladores-status', error.message, true);
  }
});

async function route() {
  if (byId('occurrence-details').open) byId('occurrence-details').close();
  const pages = ['indicadores', 'envio', 'controladores'];
  const hash = location.hash.slice(1);
  const page = pages.includes(hash) ? hash : 'indicadores';
  const admin = page === 'envio';
  for (const name of pages) {
    byId(name).hidden = name !== page;
    if (name === page) byId('tab-' + name).setAttribute('aria-current', 'page');
    else byId('tab-' + name).removeAttribute('aria-current');
  }

  showControllers();
  if (page !== 'controladores') {
    byId('controladores-login').reset();
    setPasswordVisibility(false, 'controladores-toggle-password');
  }
  if (page === 'controladores') {
    notice('controladores-status');
    try {
      await loadControllers();
    } catch (error) {
      notice('controladores-status', error.message, true);
    }
    return;
  }

  loadControllers().catch(() => updateControllersLock(false));
  if (!admin) {
    resetPasswordVisibility();
    refreshSessionBadge();
    return loadPanel();
  }
  notice('admin-status');
  try {
    const authorized = await refreshSessionBadge();
    showAdmin(authorized);
    if (authorized) await loadHistory();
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

// Eventos dos filtros do painel (aplicação automática sem botão Pesquisar)
function syncDateBoundary(side) {
  const dateKey = side === 'start' ? 'dataInicio' : 'dataFim';
  const timeKey = side === 'start' ? 'horaInicio' : 'horaFim';
  const timeInput = byId('filter-time-' + side);
  filters[dateKey] = byId('filter-date-' + side).value;
  timeInput.disabled = !filters[dateKey];
  if (timeInput.disabled) timeInput.value = '';
  filters[timeKey] = timeInput.value;
}

for (const side of ['start', 'end']) {
  const update = () => {
    syncDateBoundary(side);
    filters.pagina = 1;
    renderActiveChips();
    loadPanel();
  };
  byId('filter-date-' + side).addEventListener('change', update);
  byId('filter-time-' + side).addEventListener('change', update);
}

function applySearchFilter(immediate = false) {
  const nextSearch = byId('filter-search').value.trim();
  if (nextSearch === filters.busca && !searchDebounceTimer) return;
  filters.busca = nextSearch;
  filters.pagina = 1;
  renderActiveChips();
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = null;
  if (immediate) {
    loadPanel();
    return;
  }
  searchDebounceTimer = setTimeout(() => {
    searchDebounceTimer = null;
    loadPanel();
  }, 300);
}

byId('filter-search').addEventListener('input', () => {
  applySearchFilter(false);
});

byId('filter-search').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  applySearchFilter(true);
});

byId('filter-search').addEventListener('change', () => {
  applySearchFilter(true);
});

const dimensionMenus = [...document.querySelectorAll('.filter-choice')];
document.addEventListener('click', (event) => {
  for (const menu of dimensionMenus) {
    if (!menu.contains(event.target)) menu.open = false;
  }
});
for (const menu of dimensionMenus) {
  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return;
    event.stopPropagation();
    menu.open = false;
    menu.querySelector('summary').focus();
  });
}

byId('clear-filters').addEventListener('click', () => {
  if (!hasActiveFilters()) return;
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = null;
  filters.dataInicio = '';
  filters.dataFim = '';
  filters.busca = '';
  filters.tipo = [];
  filters.subtipo = [];
  filters.statuses = [];
  filters.area = [];
  filters.motivo = [];
  filters.pagina = 1;

  byId('filter-date-start').value = '';
  byId('filter-date-end').value = '';
  syncDateBoundary('start');
  syncDateBoundary('end');
  byId('filter-search').value = '';
  renderDimensionFilters();
  renderActiveChips();
  validateDates();
  loadPanel();
});

byId('panel-retry').addEventListener('click', () => loadPanel());
byId('refresh-panel-btn').addEventListener('click', () => loadPanel());

function setPeriodInfoOpen(open) {
  const btn = byId('period-info-btn');
  const popover = byId('period-info-popover');
  if (!btn || !popover) return;
  popover.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}

byId('period-info-btn').addEventListener('click', (event) => {
  event.stopPropagation();
  const popover = byId('period-info-popover');
  setPeriodInfoOpen(popover.hidden);
});

document.addEventListener('click', (event) => {
  const popover = byId('period-info-popover');
  if (!popover || popover.hidden) return;
  if (!event.target.closest('.info-popover-wrap')) {
    setPeriodInfoOpen(false);
  }
});

// Ordenação da tabela de ocorrências
document.querySelectorAll('#recent th .sort-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const col = btn.dataset.sort;
    if (!col) return;
    if (filters.ordem === col) {
      filters.direcao = filters.direcao === 'asc' ? 'desc' : 'asc';
    } else {
      filters.ordem = col;
      filters.direcao = col === 'data' ? 'desc' : 'asc';
    }
    filters.pagina = 1;
    renderSortHeaders();
    loadPanel();
  });
});

// Paginação
byId('page-first').addEventListener('click', () => {
  if (filters.pagina <= 1) return;
  filters.pagina = 1;
  loadPanel();
});

byId('page-prev').addEventListener('click', () => {
  if (filters.pagina <= 1) return;
  filters.pagina -= 1;
  loadPanel();
});

byId('page-next').addEventListener('click', () => {
  filters.pagina += 1;
  loadPanel();
});

byId('page-last').addEventListener('click', (event) => {
  const targetPage = Number(event.currentTarget.dataset.targetPage || '1');
  if (filters.pagina >= targetPage) return;
  filters.pagina = targetPage;
  loadPanel();
});

// Modal de Controle de Versões GEIOT
function renderVersionsTimeline() {
  const container = byId('versions-timeline');
  const items = VERSIONS.map((entry) => {
    const item = document.createElement('div');
    item.className = 'timeline-item';

    const dot = document.createElement('div');
    dot.className = 'timeline-dot' + (entry.isLatest ? ' is-latest' : '');

    const top = document.createElement('div');
    top.className = 'timeline-top';

    const verWrap = document.createElement('div');
    verWrap.className = 'timeline-ver-wrap';

    const verSpan = document.createElement('span');
    verSpan.className = 'timeline-version';
    verSpan.textContent = entry.version;
    verWrap.append(verSpan);

    if (entry.isLatest) {
      const badge = document.createElement('span');
      badge.className = 'latest-badge';
      badge.textContent = 'Atual';
      verWrap.append(badge);
    }

    const dateSpan = document.createElement('span');
    dateSpan.className = 'timeline-date';
    dateSpan.textContent = entry.date;

    top.append(verWrap, dateSpan);

    const tag = document.createElement('p');
    tag.className = 'timeline-tag';
    tag.textContent = entry.tag;

    const list = document.createElement('ul');
    list.className = 'timeline-changes';
    for (const change of entry.changes) {
      const li = document.createElement('li');
      li.textContent = change;
      list.append(li);
    }

    item.append(dot, top, tag, list);
    return item;
  });
  container.replaceChildren(...items);
}

function openVersionsModal() {
  lastFocusedBeforeModal = document.activeElement;
  renderVersionsTimeline();
  const modal = byId('versions-modal');
  modal.hidden = false;
  byId('versions-close-x').focus();
}

function closeVersionsModal() {
  const modal = byId('versions-modal');
  if (modal.hidden) return;
  modal.hidden = true;
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  } else {
    byId('version-btn').focus();
  }
  lastFocusedBeforeModal = null;
}

byId('version-btn').addEventListener('click', openVersionsModal);
byId('versions-close-x').addEventListener('click', closeVersionsModal);
byId('versions-close-btn').addEventListener('click', closeVersionsModal);
byId('versions-modal').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeVersionsModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!byId('versions-modal').hidden) {
    event.preventDefault();
    closeVersionsModal();
    return;
  }
  const popover = byId('period-info-popover');
  if (popover && !popover.hidden) {
    event.preventDefault();
    const shouldFocusBtn = popover.contains(document.activeElement) || document.activeElement === byId('period-info-btn');
    setPeriodInfoOpen(false);
    if (shouldFocusBtn) byId('period-info-btn').focus();
  }
});

// Envio de XLS e Autenticação
function setPasswordVisibility(visible, toggleId = 'toggle-password') {
  const toggle = byId(toggleId);
  byId(toggle.getAttribute('aria-controls')).type = visible ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(visible));
  toggle.setAttribute('aria-label', visible ? 'Ocultar senha' : 'Mostrar senha');
}

function resetPasswordVisibility() {
  byId('login-password').value = '';
  setPasswordVisibility(false);
}

for (const id of ['toggle-password', 'controladores-toggle-password']) {
  byId(id).addEventListener('click', (event) => {
    setPasswordVisibility(event.currentTarget.getAttribute('aria-pressed') !== 'true', id);
  });
}

byId('login').addEventListener('submit', (event) => {
  event.preventDefault();
  const { senha } = event.currentTarget.elements;
  const password = senha.value;
  resetPasswordVisibility();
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
