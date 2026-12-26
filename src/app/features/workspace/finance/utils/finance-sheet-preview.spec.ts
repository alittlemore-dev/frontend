import { Blob as NodeBlob } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { strToU8, zipSync } from 'fflate';
import { sheetPreview } from './finance-sheet-preview';

function workbook(files: Record<string, string>): Blob {
  const entries = Object.entries(files).map(([name, text]) => [name, strToU8(text)]);
  return new Blob([new Uint8Array(zipSync(Object.fromEntries(entries)))]);
}

describe('Finance sheet previews', () => {
  const original = { Blob: window.Blob, TextDecoder: window.TextDecoder };
  beforeAll(() => {
    Object.assign(window, { Blob: NodeBlob, TextDecoder });
  });
  afterAll(() => {
    Object.assign(window, original);
  });

  it('shows a sample of a quoted semicolon-delimited CSV as text', async () => {
    const csv = new Blob(['"Tea; coffee";"10,15";extra\r\n"7""";=2+2\n3;4\n5;6\n7;8']);
    await expect(sheetPreview(csv, 'csv')).resolves.toEqual([
      ['Tea; coffee', '10,15'],
      ['7"', '=2+2'],
      ['3', '4'],
      ['5', '6'],
    ]);
  });

  it('reads shared and inline Excel strings and cached values without evaluating formulas', async () => {
    const xlsx = workbook({
      'xl/sharedStrings.xml': '<sst><si><t>Кофе</t></si></sst>',
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
        <row><c t="s"><v>0</v></c><c><f>1+2</f><v>9</v></c></row>
        <row><c t="inlineStr"><is><t>Tea</t></is></c><c><f>2+2</f></c></row>
        </sheetData></worksheet>`,
    });
    await expect(sheetPreview(xlsx, 'xlsx')).resolves.toEqual([
      ['Кофе', '9'],
      ['Tea', ''],
    ]);
  });

  it('previews a workbook after the original first sheet has been removed', async () => {
    const file = workbook({
      'xl/worksheets/sheet2.xml':
        '<worksheet><sheetData><row><c><v>42</v></c></row></sheetData></worksheet>',
    });
    await expect(sheetPreview(file, 'xlsx')).resolves.toEqual([['42']]);
  });

  it('extracts only text from ODS cells', async () => {
    const ods = workbook({
      'content.xml': `<table:table xmlns:table="urn:table" xmlns:text="urn:text">
        <table:table-row><table:table-cell><text:p>&lt;img&gt;</text:p></table:table-cell></table:table-row>
        </table:table>`,
    });
    await expect(sheetPreview(ods, 'ods')).resolves.toEqual([['<img>']]);
  });

  it('skips oversized XML and rejects entity declarations', async () => {
    const huge = workbook({ 'content.xml': '<r>' + ' '.repeat(2_000_000) + '</r>' });
    const entity = workbook({ 'content.xml': '<!DOCTYPE r [<!ENTITY e "hello">]><r>&e;</r>' });
    await expect(sheetPreview(huge, 'ods')).resolves.toEqual([]);
    await expect(sheetPreview(entity, 'ods')).rejects.toThrow();
  });
});
