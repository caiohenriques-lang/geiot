export async function collectReportRows(loadPage, query) {
  const params = new URLSearchParams(query);
  params.set('tamanho', '100');
  params.set('pagina', '1');
  const first = await loadPage('?' + params);
  const rows = [...first.ocorrencias];
  for (let start = 2; start <= first.totalPaginas; start += 4) {
    const pages = Array.from({ length: Math.min(4, first.totalPaginas - start + 1) }, (_, index) => {
      const page = new URLSearchParams(params);
      page.set('pagina', String(start + index));
      return loadPage('?' + page);
    });
    const results = await Promise.all(pages);
    for (const result of results) {
      if (result.totalFiltrado !== first.totalFiltrado || result.atualizado !== first.atualizado) {
        throw new Error('A base mudou durante a exportação. Tente novamente.');
      }
      rows.push(...result.ocorrencias);
    }
  }
  if (rows.length !== first.totalFiltrado || new Set(rows.map((row) => row.oid)).size !== rows.length) {
    throw new Error('A lista mudou durante a exportação. Tente novamente.');
  }
  return { rows, charts: first.graficos };
}

export function reportTable(columns, rows) {
  const table = document.createElement('table');
  table.className = 'report-occurrences';
  const widths = [7, 4, 9, 9, 8, 9, 18, 6, 6, 13, 11];
  const group = document.createElement('colgroup');
  for (const width of widths) {
    const column = document.createElement('col');
    column.style.width = width + '%';
    group.append(column);
  }
  table.append(group);
  const heading = table.createTHead().insertRow();
  for (const label of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    heading.append(cell);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value || '—';
  }
  return table;
}

const reportNumber = new Intl.NumberFormat('pt-BR');
const reportPercent = new Intl.NumberFormat('pt-BR', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2
});
const reportTime = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo'
});

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function barChart(title, values, color) {
  const section = element('section', 'report-chart');
  section.append(element('h3', null, title));
  if (!values.length) {
    section.append(element('p', null, 'Nenhum dado neste recorte.'));
    return section;
  }
  const limit = 8;
  const shown = values.slice(0, limit);
  if (values.length > limit) {
    shown.push({
      label: 'Demais categorias (' + reportNumber.format(values.length - limit) + ')',
      total: values.slice(limit).reduce((sum, item) => sum + Number(item.total), 0)
    });
  }
  const maximum = Math.max(...shown.map((item) => item.total), 1);
  for (const item of shown) {
    const row = element('div', 'report-bar-row');
    const track = element('span', 'report-bar-track');
    const bar = element('span', 'report-bar');
    bar.style.width = (100 * item.total / maximum) + '%';
    bar.style.backgroundColor = color;
    track.append(bar);
    row.append(element('span', 'report-bar-label', item.label || item.valor),
      track, element('strong', null, reportNumber.format(item.total)));
    section.append(row);
  }
  return section;
}

function proportionChart(proportion) {
  const section = element('section', 'report-chart report-proportion');
  section.append(element('h3', null, 'Proporção de finalizados e em aberto'));
  const done = Number(proportion.finalizado || 0);
  const open = Number(proportion.emAberto || 0);
  const total = done + open;
  const body = element('div', 'report-proportion-body');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'report-donut');
  svg.setAttribute('aria-hidden', 'true');
  function circle(color) {
    const node = document.createElementNS(svg.namespaceURI, 'circle');
    for (const [key, value] of Object.entries({
      cx: 50, cy: 50, r: 39, fill: 'none', stroke: color, 'stroke-width': 15,
      pathLength: 100, transform: 'rotate(-90 50 50)'
    })) node.setAttribute(key, value);
    svg.append(node);
    return node;
  }
  circle(total ? '#e7bf7d' : '#e2e8f0');
  if (total && done) {
    const arc = circle('#8ec5ad');
    arc.setAttribute('stroke-dasharray', (done / total * 100) + ' 100');
  }
  const text = document.createElementNS(svg.namespaceURI, 'text');
  text.setAttribute('x', '50');
  text.setAttribute('y', '54');
  text.setAttribute('text-anchor', 'middle');
  text.textContent = reportNumber.format(total);
  svg.append(text);
  const legend = element('div', 'report-proportion-legend');
  for (const [label, count, color] of [['Finalizado', done, '#8ec5ad'], ['Em aberto', open, '#e7bf7d']]) {
    const line = element('div');
    const swatch = element('span', 'report-swatch');
    swatch.style.backgroundColor = color;
    line.append(swatch, element('span', null, label), element('strong', null,
      reportNumber.format(count) + (total ? ' (' + reportPercent.format(count / total) + ')' : '')));
    legend.append(line);
  }
  body.append(svg, legend);
  section.append(body, element('p', 'report-chart-note',
    'Base dos percentuais: ' + reportNumber.format(total) +
    ' ocorrências. Excluídas: ' + reportNumber.format(proportion.excluidos || 0) + '.'));
  return section;
}

export function reportCharts(charts) {
  const summary = element('section', 'report-charts-summary');
  const grid = element('div', 'report-charts-grid');
  grid.append(
    barChart('Ocorrências por tipo', charts.porTipo || [], '#93b4dc'),
    barChart('Ocorrências por subtipo', charts.porSubtipo || [], '#b7ade1'),
    barChart('Ocorrências por motivo de fechamento', charts.porMotivo || [], '#8fc6bd'),
    proportionChart(charts.proporcao || {})
  );
  summary.append(element('h2', null, 'Indicadores das ocorrências'), grid);
  return summary;
}

export async function printReport(title, subtitle, content, landscape = false, metadata = '') {
  if (document.body.classList.contains('printing-report')) return;
  const report = document.querySelector('#print-report');
  const previousTitle = document.title;
  const printHeader = document.createElement('style');
  document.body.classList.add('printing-report');

  const cleanup = () => {
    printHeader.remove();
    document.body.classList.remove('printing-report');
    document.title = previousTitle;
    report.replaceChildren();
  };

  try {
    const filterSummary = metadata.length > 300 ? metadata.slice(0, 299) + '…' : metadata;
    const page = landscape ? 'geiot-list' : 'geiot-occurrence';
    const lines = [
      'GERÊNCIA DE INTEGRAÇÃO DA OPERAÇÃO DE TRÁFEGO - GEIOT',
      'Sistema de Gerenciamento Operacional — ' + title,
      [subtitle, 'Exportado em: ' + reportTime.format(new Date()), filterSummary].filter(Boolean).join(' | ')
    ];
    const text = lines.map((line) => JSON.stringify(line.replace(/[\x00-\x1f\x7f]/g, ' '))).join(' "\\A " ');
    const mark = new Image();
    mark.src = '/logo_pbh_bhtrans.png';
    await mark.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 196;
    canvas.height = Math.round(canvas.width * mark.naturalHeight / mark.naturalWidth);
    canvas.getContext('2d').drawImage(mark, 0, 0, canvas.width, canvas.height);
    const logo = canvas.toDataURL('image/png');
    const preparedMark = new Image();
    preparedMark.src = logo;
    await preparedMark.decode();
    printHeader.media = 'print';
    printHeader.textContent = '@page ' + page + ' {' +
      '@top-left { content: ' + text + '; }' +
      '@top-right { content: url("' + logo + '"); } }';
    document.head.append(printHeader);

    report.classList.toggle('print-list', landscape);
    if (landscape) {
      const cover = element('div', 'report-cover');
      cover.append(content.firstElementChild);
      report.replaceChildren(cover, content);
    } else {
      report.replaceChildren(content);
    }
    document.title = title + ' — GEIOT';
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
    throw error;
  }
}

function bulletinTable(title, entries, total) {
  const table = element('table', 'bulletin-counts');
  const header = table.createTHead().insertRow();
  const name = element('th', null, title);
  const count = element('th', null, reportNumber.format(total));
  name.scope = count.scope = 'col';
  count.setAttribute('aria-label', 'Total: ' + reportNumber.format(total));
  header.append(name, count);
  const body = table.createTBody();
  for (const [label, quantity] of entries) {
    const row = body.insertRow();
    row.insertCell().textContent = label;
    row.insertCell().textContent = reportNumber.format(quantity);
  }
  return table;
}

function bulletinBreakdown(rows) {
  const groups = new Map();
  for (const row of rows) {
    const type = row.tipo?.trim() || 'Tipo sem informação';
    const subtype = row.subtipo?.trim() || 'Subtipo sem informação';
    if (!groups.has(type)) groups.set(type, { type, total: 0, subtypes: new Map() });
    const group = groups.get(type);
    group.total++;
    group.subtypes.set(subtype, (group.subtypes.get(subtype) || 0) + 1);
  }

  const sorted = [...groups.values()].sort((a, b) =>
    b.total - a.total || a.type.localeCompare(b.type, 'pt-BR'));
  const shown = sorted.slice(0, 7);
  const limit = Math.floor(28 / shown.length);
  const sections = shown.map(({ type, total, subtypes }) => {
    const entries = [...subtypes].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'pt-BR'));
    if (entries.length > limit) {
      const remainder = entries.splice(limit - 1);
      entries.push(['Demais subtipos (' + remainder.length + ')',
        remainder.reduce((sum, [, quantity]) => sum + quantity, 0)]);
    }
    return bulletinTable(type, entries, total);
  });
  if (sorted.length > shown.length) {
    const remaining = sorted.slice(shown.length);
    sections.push(bulletinTable('Demais tipos (' + remaining.length + ')', [],
      remaining.reduce((sum, group) => sum + group.total, 0)));
  }
  return sections;
}

function bulletinFilename(query) {
  const params = new URLSearchParams(query);
  const start = params.get('dataInicio');
  const end = params.get('dataFim');
  if (!start && !end) return 'Boletim_GEIOT_Sem_periodo';

  const format = (date, time) => date.split('-').reverse().join('-') + '_' + time.replace(':', 'h');
  return 'Boletim_GEIOT_' +
    format(start || end, params.get('horaInicio') || '00:00') + '-' +
    format(end || start, params.get('horaFim') || '23:59');
}

export async function printBulletin(rows, filters, notes, query) {
  if (document.body.classList.contains('printing-report')) return;
  const report = document.querySelector('#print-report');
  const previousTitle = document.title;
  document.body.classList.add('printing-report');
  report.classList.add('print-bulletin');

  const cleanup = () => {
    report.replaceChildren();
    report.classList.remove('print-bulletin', 'measure-bulletin');
    document.body.classList.remove('printing-report');
    document.title = previousTitle;
  };

  try {
    const logo = new Image();
    logo.src = '/logo-geiot.webp';
    logo.alt = '';
    const institutionalLogo = new Image();
    institutionalLogo.src = '/logo_pbh_bhtrans.png';
    institutionalLogo.alt = 'BHTRANS e Prefeitura de Belo Horizonte';
    await Promise.all([logo.decode(), institutionalLogo.decode()]);

    const content = element('article', 'bulletin-sheet');
    const heading = element('header', 'bulletin-heading');
    const identification = element('div');
    const title = element('div', 'bulletin-title');
    title.append(logo, element('h1', null, 'Boletim GEIOT'));
    identification.append(
      title,
      element('p', null, 'Gerência de Integração da Operação de Tráfego'),
      element('p', null, 'Dados do SGO · ' + reportNumber.format(rows.length) + ' ocorrência(s)')
    );
    heading.append(identification, institutionalLogo);
    content.append(heading, element('p', 'bulletin-filters', 'Recorte da consulta: ' + filters),
      ...bulletinBreakdown(rows));
    if (notes) {
      const relevant = element('section', 'bulletin-relevant');
      relevant.append(element('h2', null, 'Ocorrências relevantes'), element('p', null, notes));
      content.append(relevant);
    }
    const footer = element('footer', 'bulletin-footer');
    const credit = element('div');
    credit.append(
      element('div', null, 'GEIOT — Gerência de Integração da Operação de Tráfego | Prefeitura de Belo Horizonte'),
      element('div', null, 'Desenvolvido por Caio Henriques de O. L. Cordeiro'),
      element('div', null, 'https://geiot-sistemas.vercel.app/')
    );
    footer.append(credit, element('span', 'bulletin-page-number', 'Página 1'));

    const page = element('div', 'bulletin-page');
    page.append(content, footer);
    report.replaceChildren(page);
    report.classList.add('measure-bulletin');
    // Subtract the page padding, the gap and a small print-rounding tolerance.
    const availableHeight = 267 * 96 / 25.4 - footer.getBoundingClientRect().height;
    const scale = Math.min(1, availableHeight / content.getBoundingClientRect().height);
    if (scale < .78) {
      throw new Error('O boletim excede uma página. Reduza o texto ou refine o recorte e tente novamente.');
    }
    content.style.zoom = String(scale);
    report.classList.remove('measure-bulletin');
    document.title = bulletinFilename(query);
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
    throw error;
  }
}
