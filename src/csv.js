// Read and write the truck list as CSV. A bad file is refused with the row and the fix, never half loaded.
import { clock, parseClock } from './time.js';

const COLUMNS = {
  id: ['id', 'truck', 'truck id', 'load', 'load id', 'reference'],
  carrier: ['carrier', 'carrier name'],
  appt: ['appointment', 'appointment (hh:mm)', 'appt', 'time'],
  pallets: ['pallets', 'pallet count', 'qty'],
  driverless: ['driverless', 'driverless (yes/no)', 'autonomous', 'av'],
  mode: ['mode', 'mode (live/drop)', 'live/drop'],
};
const YES = /^(yes|y|true|1)$/i, NO = /^(no|n|false|0)$/i;

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim()));
}

// → { trucks, errors }. trucks is empty when there is any error.
export function readTrucks(text) {
  const [head = [], ...rows] = parseCsv(text), errors = [], trucks = [], col = {};
  for (const [key, names] of Object.entries(COLUMNS)) col[key] = head.findIndex(h => names.includes(h.toLowerCase()));
  for (const key of ['appt', 'pallets']) if (col[key] < 0) errors.push(`Column "${COLUMNS[key][0]}" is missing from the first row.`);
  if (errors.length) return { trucks: [], errors };
  const seen = new Set();
  rows.forEach((r, i) => {
    if (r.every(c => !c)) return;
    const line = i + 2, get = key => col[key] >= 0 ? r[col[key]] ?? '' : '';
    const appt = parseClock(get('appt')), pallets = Number(get('pallets')), dl = get('driverless'), mode = get('mode').toLowerCase();
    const id = get('id') || `IN-${String(trucks.length + 1).padStart(2, '0')}`;
    if (appt == null) errors.push(`Row ${line}: "${get('appt')}" is not a time. Use 24-hour HH:MM, such as 07:30.`);
    if (!Number.isInteger(pallets) || pallets < 1 || pallets > 30) errors.push(`Row ${line}: pallets must be a whole number from 1 to 30.`);
    if (dl && !YES.test(dl) && !NO.test(dl)) errors.push(`Row ${line}: driverless must be yes, no or blank.`);
    if (mode && mode !== 'live' && mode !== 'drop') errors.push(`Row ${line}: mode must be live, drop or blank.`);
    if (seen.has(id)) errors.push(`Row ${line}: the id "${id}" is used twice.`);
    seen.add(id);
    trucks.push({
      id, carrier: get('carrier') || 'Carrier', appt, pallets, rankAv: ((i * 0.618034) % 1), rankDrop: ((i * 0.414214) % 1),
      fixedDriverless: dl ? YES.test(dl) : null, fixedMode: mode || null,
    });
  });
  if (!errors.length && !trucks.length) errors.push('The file has no trucks. Add one row per truck under the headers.');
  if (trucks.length > 150) errors.push(`The file has ${trucks.length} trucks; the most this dock can show is 150.`);
  return errors.length ? { trucks: [], errors } : { trucks: trucks.sort((a, b) => a.appt - b.appt), errors };
}

const quote = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
export const writeTrucks = trucks => ['id,carrier,appointment,pallets,driverless,mode', ...trucks.map(t => [t.id, t.carrier, clock(t.appt), t.pallets, t.driverless ? 'yes' : 'no', t.mode].map(quote).join(','))].join('\r\n') + '\r\n';
