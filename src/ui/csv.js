// Rows as a CSV file for a spreadsheet.
const cell = v => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
// A cell that starts like a formula would be run by a spreadsheet, so it gets a quote in front.
const plain = v => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export const csv = rows => rows.map(r => r.map(v => cell(plain(v))).join(',')).join('\n');
