import { describe, expect, it } from 'vitest';

import { neutralizeFormula, toCsv } from './csv.js';

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

describe('payroll CSV (SPEC-011, AC-011.2, S12)', () => {
  it('quotes commas, quotes and line breaks so they round-trip as literal text', () => {
    const values = ['Rahman, Aisha', 'Say "hi"', 'line\nbreak', 'cr\rhere', 'plain'];
    const csv = toCsv(['a', 'b', 'c', 'd', 'e'], [values]);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(parseCsv(csv)).toEqual([['a', 'b', 'c', 'd', 'e'], values]);
  });

  it.each([
    ['=HYPERLINK("http://evil","x")', `'=HYPERLINK("http://evil","x")`],
    ['+1+1', "'+1+1"],
    ['-2+3', "'-2+3"],
    ['@SUM(A1)', "'@SUM(A1)"],
    ['\tcmd', "'\tcmd"],
    ['\rcmd', "'\rcmd"],
    ['Aisha', 'Aisha'],
    ['', ''],
  ])('neutralizes formula-like text %j', (input, expected) => {
    expect(neutralizeFormula(input)).toBe(expected);
    expect(parseCsv(toCsv(['x'], [[input]]))[1]).toEqual([expected]);
  });

  it('writes one CRLF-terminated line per row, header first', () => {
    expect(
      toCsv(
        ['h1', 'h2'],
        [
          ['1', '2'],
          ['3', '4'],
        ],
      ),
    ).toBe('h1,h2\r\n1,2\r\n3,4\r\n');
  });
});
