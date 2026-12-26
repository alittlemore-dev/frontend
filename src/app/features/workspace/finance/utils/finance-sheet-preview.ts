const maxRows = 4;
const maxColumns = 2;
const maxXmlBytes = 1024 * 1024;

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let separator = '';
  for (let index = 0; index <= text.length && rows.length < maxRows; index++) {
    const char = text[index] ?? '\n';
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else quoted = !quoted;
      continue;
    }
    if (!quoted && !separator && ',;\t'.includes(char)) separator = char;
    const end = char === '\n' || char === '\r';
    if (!quoted && (end || char === separator)) {
      if (row.length < maxColumns) row.push(cell.trim().slice(0, 32));
      cell = '';
      if (end) {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += char;
  }
  return rows;
}

function xml(data: Uint8Array): XMLDocument {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  if (/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text)) throw new Error('Unsupported XML');
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Malformed XML');
  return doc;
}

function excelCell(cell: Element, strings?: HTMLCollectionOf<Element>): string {
  const type = cell.getAttribute('t');
  if (type === 'inlineStr') return cell.getElementsByTagNameNS('*', 'is')[0]?.textContent ?? '';
  const value = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
  if (type === 's' && /^\d+$/.test(value)) return strings?.[Number(value)]?.textContent ?? '';
  return value;
}

export async function sheetPreview(blob: Blob, extension: string): Promise<string[][]> {
  if (extension === 'csv') return csvRows(await blob.slice(0, 8192).text());
  const { unzipSync } = await import('fflate');
  const ods = extension === 'ods';
  let sheet = ods ? 'content.xml' : '';
  const shared = 'xl/sharedStrings.xml';
  const wanted = new Set(ods ? [sheet] : [shared]);
  let entries = 0;
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
    filter: ({ name, size, originalSize }) => {
      if (++entries > 512) throw new Error('Too many archive entries');
      if (size > maxXmlBytes || originalSize > maxXmlBytes) return false;
      // Excel keeps the sheet number after earlier sheets are deleted. Sample one sheet only.
      if (!sheet && /^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
        sheet = name;
        return true;
      }
      return wanted.delete(name);
    },
  });
  if (!files[sheet]) return [];
  const strings = files[shared] ? xml(files[shared]).getElementsByTagNameNS('*', 'si') : undefined;
  const lines = xml(files[sheet]).getElementsByTagNameNS('*', ods ? 'table-row' : 'row');
  const rows: string[][] = [];
  for (const line of lines) {
    const row: string[] = [];
    for (const cell of line.children) {
      if (cell.localName !== (ods ? 'table-cell' : 'c')) continue;
      const text = ods
        ? cell.textContent || cell.getAttribute('office:value')
        : excelCell(cell, strings);
      row.push(text?.trim().slice(0, 32) ?? '');
      if (row.length === maxColumns) break;
    }
    if (row.some(Boolean)) rows.push(row);
    if (rows.length === maxRows) break;
  }
  return rows;
}
