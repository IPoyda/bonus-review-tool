// Spreadsheets run cells starting with these as formulas (CSV injection, S12).
const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralizeFormula(field: string): string {
  return FORMULA_START.test(field) ? `'${field}` : field;
}

function quote(field: string): string {
  return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
}

export function toCsv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  return [header, ...rows]
    .map((row) => `${row.map((f) => quote(neutralizeFormula(f))).join(',')}\r\n`)
    .join('');
}
