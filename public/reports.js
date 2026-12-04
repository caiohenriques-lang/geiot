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
  return rows;
}

export function reportTable(columns, rows) {
  const table = document.createElement('table');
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

export function printReport(title, subtitle, content, landscape = false) {
  if (document.body.classList.contains('printing-report')) return;
  const report = document.querySelector('#print-report');
  const previousTitle = document.title;
  const header = document.createElement('header');
  const logo = document.createElement('img');
  logo.src = '/logo_pbh_bhtrans.png';
  logo.alt = 'BHTRANS e Prefeitura de Belo Horizonte';
  const heading = document.createElement('h1');
  heading.textContent = title;
  const description = document.createElement('p');
  description.textContent = subtitle;
  header.append(logo, heading, description);
  report.classList.toggle('print-list', landscape);
  report.replaceChildren(header, content);
  document.title = title;
  document.body.classList.add('printing-report');

  const cleanup = () => {
    document.body.classList.remove('printing-report');
    document.title = previousTitle;
    report.replaceChildren();
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
    throw error;
  }
}
