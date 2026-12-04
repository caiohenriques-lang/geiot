export const columns = [
  '#', 'Status', 'Tipo de ocorrência', 'Subtipo de ocorrência', 'Endereço', 'Área atuação',
  'Grupo despacho', 'Descrição e observações', 'Data de criação', 'Data de término',
  'Usuário criador', 'Usuário acionador', 'Data validação', 'Usuário validador',
  'Subtipo original', 'Motivo de fechamento', 'Históricos não automáticos',
  'Histórico Situação Tráfego', 'oid'
];

const pad = (number) => String(number).padStart(2, '0');

function isoDate(value, date1904, XLSX) {
  if (value === null) return null;
  let date;
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value, { date1904 });
    if (parsed) date = [parsed.y, parsed.m, parsed.d, parsed.H, parsed.M, parsed.S];
  } else {
    const parts = String(value).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (parts) date = [parts[3], parts[2], parts[1], parts[4] || 0, parts[5] || 0, parts[6] || 0];
  }
  if (!date) throw new Error('Data inválida');
  const [year, month, day, hour, minute, second] = date;
  const result = year + '-' + pad(month) + '-' + pad(day) + 'T' +
    pad(hour) + ':' + pad(minute) + ':' + pad(second);
  const parsed = new Date(result + 'Z');
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 19) !== result) {
    throw new Error('Data inválida');
  }
  return result + '-03:00';
}

export function parseReport(bytes, XLSX) {
  const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  if (!signature.every((value, index) => new Uint8Array(bytes)[index] === value)) {
    throw new Error('Selecione o arquivo .xls original do relatório de ocorrências.');
  }
  const book = XLSX.read(bytes, { type: 'array', cellFormula: false });
  const sheet = book.Sheets['Relatório de Ocorrências'];
  if (!sheet) throw new Error('A aba Relatório de Ocorrências está ausente.');
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, blankrows: true });
  const header = rows.findIndex((row) =>
    row.length === columns.length && columns.every((column, index) => String(row[index]).trim() === column));
  if (header === -1) throw new Error('O cabeçalho deve conter as 19 colunas do relatório original, na mesma ordem.');
  const oidSet = new Set();
  const records = [];
  const errors = [];
  const date1904 = Boolean(book.Workbook?.WBProps?.date1904);
  for (let index = header + 1; index < rows.length; index += 1) {
    const row = rows[index];
    if (row.every((value) => value === null || value === '')) continue;
    try {
      const rawOid = row[18];
      if (typeof rawOid === 'number' && !Number.isSafeInteger(rawOid)) throw new Error('OID sem precisão');
      const oid = String(rawOid ?? '').trim().replace(/^0+(?=\d)/, '');
      if (!/^[1-9]\d{0,29}$/.test(oid)) throw new Error('OID inválido');
      if (oidSet.has(oid)) throw new Error('OID duplicado');
      const created = isoDate(row[8] === '' ? null : row[8], date1904, XLSX);
      if (!created || created.slice(0, 4) < '2026') throw new Error('Data de criação inválida para a base a partir de 2026');
      const record = columns.map((_, column) => {
        const value = row[column];
        if (value === null || value === '') return null;
        if ([8, 9, 12].includes(column)) return isoDate(value, date1904, XLSX);
        return String(value).replace(/\r\n?/g, '\n');
      });
      record[18] = oid;
      records.push(record);
      oidSet.add(oid);
    } catch (error) {
      errors.push('Linha ' + (index + 1) + ' · ' + error.message);
    }
  }
  if (errors.length) throw new Error(errors.length + ' linha(s) com erro. ' + errors.slice(0, 5).join('. '));
  if (!records.length) throw new Error('O relatório não tem ocorrências para importar.');
  if (records.length > 100000) throw new Error('Envie um relatório com até 100 mil ocorrências.');
  return records;
}
