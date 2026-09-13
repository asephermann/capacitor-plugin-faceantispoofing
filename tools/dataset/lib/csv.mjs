// Minimal RFC 4180 CSV reader/writer. Kept dependency-free on purpose: the
// dataset tools must run on any laptop with Node and nothing else installed.

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  for (; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Parses CSV text into objects keyed by the header row. */
export function parseCsvObjects(text) {
  const [header = [], ...body] = parseCsv(text);
  const columns = header.map((h) => h.trim());
  const records = body.map((cells, index) => {
    const record = {};
    columns.forEach((col, c) => {
      record[col] = (cells[c] ?? '').trim();
    });
    // 1-based line number in the file, header is line 1.
    Object.defineProperty(record, '__line', { value: index + 2, enumerable: false });
    return record;
  });
  return { columns, records };
}

function quote(value) {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function stringifyCsv(columns, records) {
  const lines = [columns.map(quote).join(',')];
  for (const record of records) {
    lines.push(columns.map((col) => quote(record[col])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
