// The client's own receiving data: what a file has to contain, how its columns are matched, and the checks on every row.
import { clock } from './time.js';
import { readXlsx, writeXlsx } from './xlsx.js';

export const FIELDS = [
  {
    key: 'appt',
    label: 'Appointment',
    required: true,
    example: '07:30',
    what: 'Booked arrival time. A time, or a date and time together.',
    names: [
      'appointment',
      'appt',
      'appointment time',
      'appt time',
      'scheduled',
      'scheduled time',
      'scheduled arrival',
      'eta',
      'slot',
      'dock time',
      'time',
    ],
  },
  {
    key: 'pallets',
    label: 'Pallets',
    required: true,
    example: '24',
    what: 'Pallets on the trailer, 1 to 30.',
    names: ['pallets', 'pallet count', 'pallet qty', 'plts', 'plt', 'skids', 'qty', 'quantity', 'number of pallets'],
  },
  {
    key: 'date',
    label: 'Date',
    example: '2026-11-16',
    what: 'Day of the appointment. Send several days to see typical and peak days.',
    names: ['date', 'appointment date', 'appt date', 'receipt date', 'received date', 'delivery date', 'day'],
  },
  {
    key: 'arrived',
    label: 'Actual arrival',
    example: '07:52',
    what: 'When the truck really checked in. Replaces our random early and late arrivals.',
    names: [
      'actual arrival',
      'arrived',
      'arrival',
      'arrival time',
      'check in',
      'check-in',
      'checkin',
      'check in time',
      'gate in',
      'actual',
    ],
  },
  {
    key: 'left',
    label: 'Departure',
    example: '09:41',
    what: 'When the truck left the site. With the actual arrival, the model is checked against your real times.',
    names: [
      'departure',
      'departed',
      'actual departure',
      'departure time',
      'left',
      'gate out',
      'check out',
      'check-out',
      'checkout',
      'check out time',
      'time out',
      'released',
    ],
  },
  {
    key: 'id',
    label: 'Truck or load ID',
    example: 'PO-10482',
    what: 'Rows with the same ID on the same day are added up as one truck.',
    names: [
      'id',
      'truck',
      'truck id',
      'load',
      'load id',
      'load number',
      'load #',
      'trailer',
      'trailer id',
      'trailer number',
      'shipment',
      'shipment id',
      'reference',
      'ref',
      'bol',
      'po',
      'po number',
    ],
  },
  {
    key: 'carrier',
    label: 'Carrier',
    example: 'Northline Freight',
    what: 'Trucking company.',
    names: ['carrier', 'carrier name', 'scac', 'trucking company', 'vendor', 'supplier'],
  },
  {
    key: 'type',
    label: 'Trailer type',
    example: 'dry',
    what: 'dry, refrigerated or floor-loaded. Leave it out and the shares you choose are applied.',
    names: ['trailer type', 'equipment', 'equipment type', 'type', 'commodity', 'temperature', 'temp'],
  },
  {
    key: 'mode',
    label: 'Live or drop',
    example: 'live',
    what: 'live if the driver waits, drop if the trailer is left.',
    names: ['live or drop', 'live/drop', 'mode', 'unload type', 'drop'],
  },
  {
    key: 'driverless',
    label: 'Driverless',
    example: 'no',
    what: 'yes or no. Leave it out and the share you choose is applied.',
    names: ['driverless', 'autonomous', 'av', 'automated'],
  },
  {
    key: 'site',
    label: 'Site',
    example: 'North hub',
    what: 'Which of your sites the truck came to. With two or more, Handoff says which one to get ready first.',
    whole: true, // "minutes on site" is not the name of a site
    names: [
      'site',
      'site name',
      'site id',
      'facility',
      'facility name',
      'location',
      'warehouse',
      'warehouse name',
      'dc',
      'distribution center',
      'terminal',
      'building',
      'plant',
      'destination',
      'receiving site',
      'ship to',
    ],
  },
];
const MAX_TRUCKS = 150,
  MAX_DAYS = 90;
export const MAX_SITES = 12;

/* ---------- reading files ---------- */
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split('\n', 1)[0],
    count = c => first.split(c).length,
    sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map(r => r.map(c => c.trim()));
}

// → { headers, rows, line } where line is the file row of rows[0]. Throws an Error with a message for the user.
export async function readTable(name, buffer) {
  if (!/\.(csv|txt|xlsx)$/i.test(name))
    throw new Error(
      /\.xls$/i.test(name)
        ? 'This is the old .xls format. In Excel, choose Save As and pick .xlsx or CSV.'
        : 'Use an Excel (.xlsx) or CSV file.',
    );
  let table;
  if (/\.xlsx$/i.test(name)) {
    let sheets;
    try {
      sheets = Object.values(await readXlsx(buffer));
    } catch {
      throw new Error('This workbook could not be opened. Save it again as .xlsx, without a password, or as CSV.');
    }
    const score = rows => Object.keys(guessColumns(rows[headerRow(rows)] ?? [])).length;
    table = sheets.filter(r => r.length).sort((a, b) => score(b) - score(a))[0] ?? []; // the sheet whose headers fit best
  } else table = parseCsv(new TextDecoder().decode(buffer));
  const h = headerRow(table);
  if (h < 0) throw new Error('The file is empty.');
  return { headers: table[h].map(v => String(v ?? '').trim()), rows: table.slice(h + 1), line: h + 2 };
}

const headerRow = rows => rows.findIndex(r => r.filter(v => v != null && v !== '').length >= 2); // skips a title line

/* ---------- matching columns ---------- */
const tidy = s =>
  String(s ?? '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[_\-./]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
export function guessColumns(headers) {
  // → { field key: column index }
  const map = {},
    used = new Set(),
    heads = headers.map(tidy);
  const claim = test => {
    for (const f of FIELDS)
      if (map[f.key] == null) {
        const i = heads.findIndex((h, k) => h && !used.has(k) && test(h, f));
        if (i >= 0) {
          map[f.key] = i;
          used.add(i);
        }
      }
  };
  claim((h, f) => f.names.some(n => tidy(n) === h));
  claim((h, f) => !f.whole && f.names.some(n => tidy(n).length > 3 && h.includes(tidy(n))));
  return map;
}

/* ---------- reading cells ---------- */
const pad = n => String(n).padStart(2, '0'),
  iso = (y, m, d) => {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
const fromSerial = n => new Date(Math.round((Math.floor(n) - 25569) * 864e5)).toISOString().slice(0, 10);
export function readTime(v) {
  // minutes after midnight, or null
  if (typeof v === 'number') return v >= 0 ? Math.round((v % 1) * 1440) % 1440 : null;
  const m = /(?:^|[ T])(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?(?:Z|[+-]\d{2}:?\d{2})?$/i.exec(
    String(v ?? '').trim(),
  );
  if (!m) return null;
  let h = +m[1];
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (/pm/i.test(m[3]) ? 12 : 0);
  }
  return h < 24 && +m[2] < 60 ? h * 60 + +m[2] : null;
}

export function readDate(v, dayFirst = false) {
  // "YYYY-MM-DD", or null
  if (typeof v === 'number') return v >= 20000 && v < 80000 ? fromSerial(v) : null;
  const s = String(v ?? '').trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(s);
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  return dayFirst ? iso(y, +m[2], +m[1]) : iso(y, +m[1], +m[2]);
}

const blank = v => v == null || String(v).trim() === '';

/* ---------- checking and building ---------- */
const siteOf = (r, map) => (blank(r[map.site]) ? 'No site name' : String(r[map.site]).trim());
// The sites in a file, the busiest first: [{ name, rows }]. Empty when the file is about one site.
export function sitesIn({ rows }, map) {
  if (map.site == null) return [];
  const count = new Map();
  for (const r of rows) if (r.some(v => !blank(v))) count.set(siteOf(r, map), (count.get(siteOf(r, map)) ?? 0) + 1);
  return count.size < 2 ? [] : [...count].map(([name, rows]) => ({ name, rows })).sort((a, b) => b.rows - a.rows);
}

// → { days: [{ date, trucks, pallets }], problems, notes, used, skipped }. site: only the rows of that one.
export function buildDays({ headers, rows, line }, map, site = null) {
  const missing = FIELDS.filter(f => f.required && map[f.key] == null);
  if (missing.length)
    return {
      days: [],
      problems: missing.map(f => `Choose the column that holds "${f.label}".`),
      notes: [],
      used: 0,
      skipped: 0,
    };
  const get = (r, key) => (map[key] == null ? null : r[map[key]]),
    full = rows
      .map((r, i) => ({ r, n: line + i }))
      .filter(({ r }) => r.some(v => !blank(v)) && (site == null || siteOf(r, map) === site));
  const problems = [],
    notes = [],
    dateCells = full.map(({ r }) => (map.date != null ? get(r, 'date') : get(r, 'appt')));
  const parts = dateCells.map(v => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d/.exec(String(v ?? '').trim())).filter(Boolean),
    dayFirst = parts.some(m => +m[1] > 12);
  if (parts.length && !dayFirst && !parts.some(m => +m[2] > 12))
    notes.push('Dates were read as month/day/year. If yours are day/month, write them as 2026-11-16.');
  const byDay = new Map();
  let skipped = 0,
    capped = 0,
    joined = 0,
    badExtra = 0,
    undated = 0;
  for (const { r, n } of full) {
    const appt = readTime(get(r, 'appt')),
      rawPallets = get(r, 'pallets'),
      pallets = blank(rawPallets) ? NaN : Number(String(rawPallets).replace(/,/g, '')),
      before = problems.length;
    if (appt == null)
      problems.push(
        `Row ${n}: ${blank(get(r, 'appt')) ? 'the appointment is blank' : `"${get(r, 'appt')}" is not a time`}. Use 07:30 or 7:30 AM.`,
      );
    if (!(pallets > 0))
      problems.push(
        `Row ${n}: ${blank(rawPallets) ? 'pallets is blank' : `"${rawPallets}" is not a pallet count`}. Use a number from 1 to 30.`,
      );
    let date = null;
    if (map.date != null && !blank(get(r, 'date'))) {
      date = readDate(get(r, 'date'), dayFirst);
      if (!date) problems.push(`Row ${n}: "${get(r, 'date')}" is not a date. Use 2026-11-16.`);
    } else date = readDate(get(r, 'appt'), dayFirst);
    if (problems.length > before) {
      skipped++;
      continue;
    }
    if (!date) undated++;
    const day = byDay.get(date ?? '') ?? byDay.set(date ?? '', new Map()).get(date ?? ''),
      id = blank(get(r, 'id')) ? null : String(get(r, 'id')).trim();
    const was = id && day.get(id),
      left = blank(get(r, 'left')) ? null : readTime(get(r, 'left'));
    if (was) {
      if (left != null && was.left != null) was.left = left; // the last line of a truck is the one it left with
      was.pallets += pallets;
      was.appt = Math.min(was.appt, appt);
      joined++;
      continue;
    }
    const arrived = blank(get(r, 'arrived')) ? null : readTime(get(r, 'arrived')),
      dl = String(get(r, 'driverless') ?? '').trim(),
      md = String(get(r, 'mode') ?? '').trim();
    const fixedDriverless = /^(y|yes|true|1|driverless|autonomous)$/i.test(dl)
        ? true
        : /^(n|no|false|0)$/i.test(dl)
          ? false
          : null,
      fixedMode = /drop/i.test(md) ? 'drop' : /live/i.test(md) ? 'live' : null;
    const ty = String(get(r, 'type') ?? '').trim(),
      fixedType = /reefer|refrig|frozen|chill|cold|fresh/i.test(ty)
        ? 'reefer'
        : /floor|loose|carton|parcel|container/i.test(ty)
          ? 'floor'
          : /dry|van|pallet|ambient/i.test(ty)
            ? 'dry'
            : null;
    if (
      (!blank(get(r, 'arrived')) && arrived == null) ||
      (!blank(get(r, 'left')) && left == null) ||
      (dl && fixedDriverless == null) ||
      (md && !fixedMode) ||
      (ty && !fixedType)
    )
      badExtra++;
    const key = id ?? `Truck ${day.size + 1}`;
    day.set(key, {
      id: key,
      carrier: blank(get(r, 'carrier')) ? 'Carrier' : String(get(r, 'carrier')).trim(),
      appt,
      pallets,
      arrived,
      left,
      fixedDriverless,
      fixedMode,
      fixedType,
      rankType: (day.size * 0.754878) % 1,
      rankAv: (day.size * 0.618034) % 1,
      rankDrop: (day.size * 0.414214) % 1,
    });
  }
  if (!full.length) problems.push('There are no rows under the headers.');
  if (undated && undated < full.length - skipped)
    notes.push(`${undated} rows have no date. They were kept together as their own day.`);
  const days = [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, map2]) => {
      const trucks = [...map2.values()]
        .map(t => {
          const p = Math.max(1, Math.round(t.pallets));
          if (p > 30) capped++;
          let late = t.arrived == null ? null : t.arrived - t.appt;
          if (late > 720) late -= 1440;
          else if (late < -720) late += 1440; // across midnight
          const { arrived, left, ...rest } = t,
            stay = arrived == null || left == null ? null : (left - arrived + 1440) % 1440; // also across midnight
          return { ...rest, pallets: Math.min(30, p), fixedOffset: late, ...(stay ? { fixedStay: stay } : {}) };
        })
        .sort((a, b) => a.appt - b.appt);
      return { date: date || null, trucks, pallets: trucks.reduce((a, t) => a + t.pallets, 0) };
    });
  if (joined)
    notes.push(
      joined === 1
        ? '1 row shared a truck ID with another row and was added to that truck.'
        : `${joined} rows shared a truck ID with another row and were added to that truck.`,
    );
  if (capped)
    notes.push(
      capped === 1
        ? '1 truck had more than 30 pallets and was counted as 30, a full 53 ft trailer.'
        : `${capped} trucks had more than 30 pallets and were counted as 30, a full 53 ft trailer.`,
    );
  if (map.left != null && map.arrived == null)
    notes.push('Departures are only used together with the actual arrival. Choose that column too.');
  if (badExtra)
    notes.push(
      `${badExtra} ${badExtra === 1 ? 'row' : 'rows'} had an optional value that could not be read, so it was ignored.`,
    );
  const big = days.find(d => d.trucks.length > MAX_TRUCKS);
  if (big) {
    problems.unshift(
      `${big.date ?? 'One day'} has ${big.trucks.length} trucks. The most this dock can run is ${MAX_TRUCKS} a day.`,
    );
    return { days: [], problems, notes, used: 0, skipped };
  }
  if (days.length > MAX_DAYS) {
    problems.unshift(`The file covers ${days.length} days. Send up to ${MAX_DAYS}.`);
    return { days: [], problems, notes, used: 0, skipped };
  }
  return { days, problems, notes, used: full.length - skipped, skipped };
}

// Every site in a file with its days, and the first one to look at. → { sites: [{ name, days, problems }], site, days, day, pick }, or null
export function companyIn(table, map) {
  const sites = sitesIn(table, map)
    .slice(0, MAX_SITES)
    .map(({ name }) => ({ name, ...buildDays(table, map, name) }))
    .filter(s => s.days.length)
    .map(({ name, days, problems, skipped }) => ({ name, days, problems, skipped }));
  if (sites.length < 2) return null;
  const [{ name, days }] = sites;
  return { sites, site: name, days, day: typicalDay(days), pick: 'typical' };
}

export const typicalDay = days => {
  const mean = days.reduce((a, d) => a + d.pallets, 0) / days.length;
  return days.reduce((b, d) => (Math.abs(d.pallets - mean) < Math.abs(b.pallets - mean) ? d : b));
};

export const busiestDay = days => days.reduce((b, d) => (d.pallets > b.pallets ? d : b));

/* ---------- templates ---------- */
const sampleRows = days =>
  days.flatMap(({ date, trucks }) =>
    trucks.map(t => [
      t.id,
      t.carrier,
      date,
      clock(t.appt),
      clock((Math.round(t.arrive ?? t.appt) + 1440) % 1440),
      t.left == null ? '' : clock((Math.round(t.left) + 1440) % 1440),
      t.pallets,
      { dry: 'dry', reefer: 'refrigerated', floor: 'floor-loaded' }[t.type],
      t.mode,
      t.driverless ? 'yes' : 'no',
      'North hub',
    ]),
  );
const HEAD = [
  'Truck or load ID',
  'Carrier',
  'Date',
  'Appointment',
  'Actual arrival',
  'Departure',
  'Pallets',
  'Trailer type',
  'Live or drop',
  'Driverless',
  'Site',
];
export const templateXlsx = days =>
  writeXlsx([
    { name: 'Receiving', headers: HEAD, widths: [18, 24, 13, 14, 15, 12, 10, 14, 14, 12, 14], rows: sampleRows(days) },
    {
      name: 'What to enter',
      headers: ['Column', 'Needed?', 'What to enter', 'Example'],
      widths: [20, 12, 80, 20],
      rows: FIELDS.map(f => [f.label, f.required ? 'Required' : 'Optional', f.what, f.example]),
    },
  ]);
const quote = v => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
export const templateCsv = days => [HEAD, ...sampleRows(days)].map(r => r.map(quote).join(',')).join('\r\n') + '\r\n';
