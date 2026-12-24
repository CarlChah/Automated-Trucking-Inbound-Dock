// The client's own receiving data: what a file has to contain, how its columns are matched, and the checks on every row.
import { ROUTES } from './schedule.js';
import { clock } from './time.js';
import { readXlsx, writeXlsx } from './xlsx.js';

// names: also found inside a longer header. exact: only as the whole header, because it says too little or stands in other names too.
export const FIELDS = [
  {
    key: 'appt',
    label: 'Appointment',
    required: true,
    example: '07:30',
    what: 'Booked arrival time. A time, or a date and time together. Without it, the actual arrival counts as booked.',
    names: [
      'appointment',
      'appt',
      'appointment time',
      'appt time',
      'appointment start',
      'appointment date time',
      'scheduled',
      'scheduled time',
      'scheduled start',
      'scheduled arrival',
      'planned arrival',
      'planned arrival time',
      'planned time',
      'requested time',
      'booked',
      'booking time',
      'window start',
      'time window start',
      'slot',
      'slot start',
      'dock time',
      'eta',
      'rendez vous',
      'heure de rendez vous',
      'rdv',
      'heure prevue',
      'cita',
      'hora de cita',
      'termin',
    ],
    exact: ['time', 'start', 'start time', 'heure', 'hora', 'uhrzeit'],
  },
  {
    key: 'pallets',
    label: 'Pallets',
    wanted: true,
    example: '24',
    what: 'Pallets on the trailer, 1 to 30. Without it, every truck counts with 22.',
    names: [
      'pallets',
      'pallet',
      'pallet count',
      'pallet qty',
      'plts',
      'plt',
      'plt qty',
      'skids',
      'skid count',
      'number of pallets',
      'no of pallets',
      'pallet spots',
      'handling units',
      'palettes',
      'nombre de palettes',
      'nb palettes',
      'tarimas',
      'paletas',
      'paletten',
    ],
    exact: ['qty', 'quantity', 'hu', 'hus', 'spots', 'positions'],
  },
  {
    key: 'date',
    label: 'Date',
    example: '2026-11-16',
    what: 'Day of the appointment. Send several days to see typical and peak days.',
    names: [
      'date',
      'appointment date',
      'appt date',
      'planned arrival date',
      'scheduled date',
      'receipt date',
      'received date',
      'delivery date',
      'service date',
      'date de livraison',
      'fecha',
      'datum',
    ],
    exact: ['day', 'jour', 'dia'],
  },
  {
    key: 'arrived',
    label: 'Actual arrival',
    wanted: true,
    example: '07:52',
    what: 'When the truck really checked in. Replaces our random early and late arrivals.',
    names: [
      'actual arrival',
      'actual arrival time',
      'arrived',
      'arrived at',
      'arrival',
      'arrival time',
      'check in',
      'check in time',
      'checkin',
      'checked in',
      'gate in',
      'gate in time',
      'time in',
      'in time',
      'ata',
      'entry time',
      'arrivee',
      'heure d arrivee',
      'llegada',
      'hora de llegada',
      'ankunft',
    ],
    exact: ['actual', 'in', 'entry', 'entree', 'entrada'],
  },
  {
    key: 'left',
    label: 'Departure',
    wanted: true,
    example: '09:41',
    what: 'When the truck left the site. With the actual arrival, the model is checked against your real times.',
    names: [
      'departure',
      'departed',
      'departed at',
      'actual departure',
      'departure time',
      'gate out',
      'gate out time',
      'check out',
      'check out time',
      'checkout',
      'checked out',
      'time out',
      'out time',
      'released',
      'atd',
      'exit time',
      'depart',
      'heure de depart',
      'sortie',
      'salida',
      'hora de salida',
      'abfahrt',
    ],
    exact: ['left', 'out', 'exit'],
  },
  {
    key: 'id',
    label: 'Truck or load ID',
    example: 'PO-10482',
    what: 'Rows with the same ID on the same day are added up as one truck.',
    names: [
      'truck',
      'truck id',
      'load',
      'load id',
      'load number',
      'load #',
      'trailer',
      'trailer id',
      'trailer number',
      'trailer #',
      'shipment',
      'shipment id',
      'shipment number',
      'appointment id',
      'appointment number',
      'confirmation number',
      'reference',
      'reference number',
      'bol',
      'po number',
      'remorque',
    ],
    exact: ['id', 'ref', 'po'],
  },
  {
    key: 'carrier',
    label: 'Carrier',
    example: 'Northline Freight',
    what: 'Trucking company.',
    names: [
      'carrier',
      'carrier name',
      'scac',
      'trucking company',
      'trucking co',
      'trucker',
      'haulier',
      'hauler',
      'forwarder',
      'forwarding agent',
      'transport company',
      'vendor',
      'supplier',
      'transporteur',
      'transportista',
      'spediteur',
    ],
    exact: [],
  },
  {
    key: 'type',
    label: 'Trailer type',
    example: 'dry',
    what: 'dry, refrigerated or floor-loaded. Leave it out and the shares you choose are applied.',
    names: [
      'trailer type',
      'equipment',
      'equipment type',
      'equip type',
      'commodity',
      'temperature',
      'temp',
      'type de remorque',
    ],
    exact: ['type'],
  },
  {
    key: 'mode',
    label: 'Live or drop',
    example: 'live',
    what: 'live if the driver waits, drop if the trailer is left.',
    names: ['live or drop', 'live/drop', 'live drop', 'drop live', 'unload type', 'load type', 'delivery type'],
    exact: ['mode', 'drop', 'live'],
  },
  {
    key: 'driverless',
    label: 'Driverless',
    example: 'no',
    what: 'yes or no. Leave it out and the share you choose is applied.',
    names: ['driverless', 'autonomous', 'automated'],
    exact: ['av'],
  },
  {
    key: 'from',
    label: 'From',
    example: 'Central factory',
    what: 'Where the load comes from: a place, a supplier or a route. Shows which routes could go driverless first.',
    names: [
      'origin',
      'origin city',
      'origin name',
      'ship from',
      'shipped from',
      'shipper',
      'shipper name',
      'pickup location',
      'pickup city',
      'lane',
      'route',
      'provenance',
      'origine',
      'origen',
      'herkunft',
    ],
    exact: ['from', 'source'],
  },
  {
    key: 'miles',
    label: 'Miles',
    example: '640',
    what: 'How far that is, one way. In kilometers if the header says km.',
    names: ['miles', 'mileage', 'distance', 'kilometers', 'kilometres', 'distancia', 'entfernung'],
    exact: ['km', 'mi'],
  },
  {
    key: 'status',
    label: 'Status',
    example: 'completed',
    what: 'Bookings that were cancelled or missed are left out.',
    names: ['status', 'appointment status', 'load status', 'statut', 'estado'],
    exact: ['state'],
  },
  {
    key: 'site',
    label: 'Site',
    example: 'North hub',
    what: 'Which of your sites the truck came to. With two or more, Handoff says which one to get ready first.',
    names: [],
    exact: [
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
      'entrepot',
      'almacen',
      'lager',
      'standort',
    ],
  },
];
const MAX_TRUCKS = 150,
  MAX_DAYS = 400;
export const MAX_SITES = 12;

/* ---------- reading files ---------- */
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const top = text.split('\n', 20).join('\n'), // not the first line alone: that can be a title
    count = c => top.split(c).length,
    sep = [',', ';', '\t', '|'].sort((a, b) => count(b) - count(a))[0];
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
  } else table = parseCsv(decode(buffer));
  const h = headerRow(table);
  if (h < 0) throw new Error('The file is empty.');
  return { headers: table[h].map(v => String(v ?? '').trim()), rows: table.slice(h + 1), line: h + 2 };
}

// The row with the most names that are known. A report can have a title and other lines above it.
const headerRow = rows => {
  const known = rows.slice(0, 20).map(r => Object.keys(guessColumns(r)).length),
    best = Math.max(0, ...known);
  return best > 1 ? known.indexOf(best) : rows.findIndex(r => r.filter(v => v != null && v !== '').length >= 2);
};
// Excel saves a CSV in the letters of the computer, not always as UTF-8.
const decode = buffer => {
  const [a, b] = new Uint8Array(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, Math.min(2, buffer.byteLength));
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
};

/* ---------- matching columns ---------- */
const tidy = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // é is e
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[_\-./'’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const within = (head, name) => ` ${head} `.includes(` ${name} `) || ` ${head} `.includes(` ${name}s `);
// What a cell says about a field with only a few answers, or null.
const READ = {
  mode: v => (/drop/i.test(v) ? 'drop' : /live/i.test(v) ? 'live' : null),
  type: v =>
    /reefer|refrig|frozen|chill|cold|fresh|^rf|^r$/i.test(v)
      ? 'reefer'
      : /floor|loose|carton|parcel|container/i.test(v)
        ? 'floor'
        : /dry|van|pallet|ambient|^dv/i.test(v)
          ? 'dry'
          : null,
};
export function guessColumns(headers, rows = []) {
  // → { field key: column index }. A whole header counts more than a part of it, and a long name more than a short one.
  const map = {},
    used = new Set(),
    found = [];
  headers.map(tidy).forEach((head, i) => {
    if (!head) return;
    for (const f of FIELDS) {
      const names = f.names.map(tidy);
      if ([...names, ...f.exact.map(tidy)].includes(head)) found.push({ i, f, by: 100 });
      else {
        const by = Math.max(0, ...names.filter(n => n.length > 2 && within(head, n)).map(n => n.length));
        if (by) found.push({ i, f, by });
      }
    }
  });
  for (const { i, f } of found.sort((a, b) => b.by - a.by || a.i - b.i))
    if (map[f.key] == null && !used.has(i)) {
      map[f.key] = i;
      used.add(i);
    }
  // "Load type" can be live or drop, or the kind of trailer: what stands in it decides
  const says = (key, i) => rows.slice(0, 200).filter(r => READ[key](String(r[i] ?? ''))).length;
  for (const [a, b] of [
    ['type', 'mode'],
    ['mode', 'type'],
  ])
    if (map[a] != null && map[b] == null && !says(a, map[a]) && says(b, map[a])) {
      map[b] = map[a];
      delete map[a];
    }
  // "Trailer" can hold "Dry van" and "Location" can hold "Door 12": not a truck's own ID, and not a site
  const cells = i => rows.slice(0, 200).map(r => String(r[i] ?? '')).filter(v => v.trim()), // prettier-ignore
    mostly = (i, test) => i != null && cells(i).filter(test).length > cells(i).length / 2;
  if (mostly(map.id, v => !/\d/.test(v) && (READ.type(v) || READ.mode(v)))) {
    if (map.type == null && says('type', map.id)) map.type = map.id;
    delete map.id;
  }
  if (mostly(map.site, v => /^\s*(dock|door|bay|lane|spot|d)?\s*[-#]?\s*\d{1,3}\s*$/i.test(v))) delete map.site;
  return map;
}

/* ---------- reading cells ---------- */
const pad = n => String(n).padStart(2, '0'),
  iso = (y, m, d) => {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
const MONTHS = [
  /^(jan|ene)/i,
  /^(feb|f[eé]v)/i,
  /^m[aä]r/i,
  /^a[bpv]r/i,
  /^ma[iy]/i,
  /^jui?n/i,
  /^jui?l/i,
  /^a(ug|g|o)/i,
  /^sep/i,
  /^o[ck]t/i,
  /^nov/i,
  /^d([eé]c|ic|ez)/i,
];
const fromSerial = n => new Date(Math.round((Math.floor(n) - 25569) * 864e5)).toISOString().slice(0, 10);
export function readTime(v) {
  // minutes after midnight, or null
  const plain = /^\s*(\d{1,2})(\d{2})\s*$/.exec(v); // 0730, also as a number
  if (plain)
    return (typeof v !== 'number' || v >= 100) && +plain[1] < 24 && +plain[2] < 60 ? plain[1] * 60 + +plain[2] : null;
  if (typeof v === 'number') return v >= 0 ? Math.round((v % 1) * 1440) % 1440 : null;
  const m =
    /(?:^|[ T])(\d{1,2})(?::|\s?h\s?)(\d{2})?(?::\d{2}(?:\.\d+)?)?\s*(am|pm|a\.m\.|p\.m\.)?(?:Z|[+-]\d{2}:?\d{2})?$/i.exec(
      String(v ?? '').trim(),
    );
  if (!m) return null;
  let h = +m[1];
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (/^p/i.test(m[3]) ? 12 : 0);
  }
  return h < 24 && +(m[2] ?? 0) < 60 ? h * 60 + +(m[2] ?? 0) : null;
}

export function readDate(v, dayFirst = false) {
  // "YYYY-MM-DD", or null
  if (typeof v === 'number') return v >= 20000 && v < 80000 ? fromSerial(v) : null;
  const s = String(v ?? '').trim();
  return written(s, dayFirst) ?? written(s.replace(/^[a-zéû]{2,10}\.?,? /i, ''), dayFirst); // "Mon 11/16/2026"
}
function written(s, dayFirst) {
  let m = /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[- ]([a-zéû]{3,9})\.?[-, ]+(\d{4}|\d{2})\b/i.exec(s); // 16-Nov-2026
  const word = m ? [m[2], m[1], m[3]] : /^([a-zéû]{3,9})\.? (\d{1,2}),? (\d{4})\b/i.exec(s)?.slice(1); // Nov 16, 2026
  if (word) {
    const month = MONTHS.findIndex(x => x.test(word[0]));
    return month < 0 ? null : iso(+word[2] + (word[2].length === 2 ? 2000 : 0), month + 1, +word[1]);
  }
  m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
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

const USUAL = 22, // pallets on a truck when the file does not say
  FARTHEST = 5000, // miles
  LONGEST = 1200; // minutes a truck can be on site. Longer is a trailer that was left, or a mistake
const daysApart = (a, b) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) : null);
// Two rows with the same ID that are not the same visit.
const apart = (a, b) =>
  a.arrived != null && b.arrived != null ? Math.abs(a.arrived - b.arrived) > 30 : Math.abs(a.appt - b.appt) > 120;
// → { days: [{ date, trucks, pallets }], problems, notes, used, skipped }. site: only the rows of that one.
export function buildDays({ headers, rows, line }, map, site = null) {
  const booked = map.appt != null,
    counted = map.pallets != null;
  if (!booked && map.arrived == null)
    return {
      days: [],
      problems: ['Choose the column that holds "Appointment", or the one with the actual arrival.'],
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
    when = booked ? 'appt' : 'arrived',
    dated = ['date', when, 'arrived'].filter((k, i, all) => map[k] != null && all.indexOf(k) === i);
  const parts = full
      .flatMap(({ r }) => dated.map(k => get(r, k)))
      .map(v => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d/.exec(String(v ?? '').trim()))
      .filter(Boolean),
    dayFirst = parts.some(m => +m[1] > 12),
    perMile = /\bkm\b|kilomet/i.test(headers[map.miles] ?? '') ? 0.6214 : 1;
  if (parts.length && !dayFirst && !parts.some(m => +m[2] > 12))
    notes.push('Dates were read as month/day/year. If yours are day/month, write them as 2026-11-16.');
  const byDay = new Map();
  let skipped = 0,
    capped = 0,
    joined = 0,
    badExtra = 0,
    undated = 0,
    gone = 0,
    odd = 0,
    walkins = 0;
  for (const { r, n } of full) {
    if (/cancel|annul|no.?show|missed|refused|rejected|deleted|void/i.test(get(r, 'status') ?? '')) {
      gone++;
      continue;
    }
    const walkin = booked && blank(get(r, 'appt')) && readTime(get(r, 'arrived')) != null, // came without a booking
      at = walkin ? 'arrived' : when,
      appt = readTime(get(r, at)),
      rawPallets = get(r, 'pallets'),
      pallets = !counted ? USUAL : blank(rawPallets) ? NaN : Number(String(rawPallets).replace(/,/g, '')),
      before = problems.length;
    if (appt == null)
      problems.push(
        `Row ${n}: ${blank(get(r, when)) ? `the ${booked ? 'appointment' : 'arrival'} is blank` : `"${get(r, when)}" is not a time`}. Use 07:30 or 7:30 AM.`,
      );
    if (!(pallets > 0))
      problems.push(
        `Row ${n}: ${blank(rawPallets) ? 'pallets is blank' : `"${rawPallets}" is not a pallet count`}. Use a number from 1 to 30.`,
      );
    let date = null;
    if (map.date != null && !blank(get(r, 'date'))) {
      date = readDate(get(r, 'date'), dayFirst);
      if (!date) problems.push(`Row ${n}: "${get(r, 'date')}" is not a date. Use 2026-11-16.`);
    } else for (const k of [at, 'arrived']) date ??= readDate(get(r, k), dayFirst);
    if (problems.length > before) {
      skipped++;
      continue;
    }
    if (!date) undated++;
    if (walkin) walkins++;
    const day = byDay.get(date ?? '') ?? byDay.set(date ?? '', new Map()).get(date ?? ''),
      id = blank(get(r, 'id')) ? null : String(get(r, 'id')).trim();
    const arrived = blank(get(r, 'arrived')) ? null : readTime(get(r, 'arrived')),
      left = blank(get(r, 'left')) ? null : readTime(get(r, 'left')),
      // days between coming and leaving, when both say the date
      nights = daysApart(readDate(get(r, 'arrived'), dayFirst), readDate(get(r, 'left'), dayFirst));
    // the same trailer can come twice a day
    let name = id;
    for (let i = 2; name && day.has(name) && apart(day.get(name), { arrived, appt }); i++) name = `${id} (${i})`;
    const was = name && day.get(name);
    if (was) {
      if (left != null && was.left != null) was.left = left; // the last line of a truck is the one it left with
      if (counted) was.pallets += pallets;
      was.appt = Math.min(was.appt, appt);
      joined++;
      continue;
    }
    const dl = String(get(r, 'driverless') ?? '').trim(),
      md = String(get(r, 'mode') ?? '').trim();
    const fixedDriverless = /^(y|yes|true|1|driverless|autonomous)$/i.test(dl)
        ? true
        : /^(n|no|false|0)$/i.test(dl)
          ? false
          : null,
      fixedMode = READ.mode(md);
    const ty = String(get(r, 'type') ?? '').trim(),
      fixedType = READ.type(ty),
      far = blank(get(r, 'miles')) ? null : parseFloat(String(get(r, 'miles')).replace(/,/g, '')) * perMile,
      miles = far > 0 && far <= FARTHEST ? Math.round(far) : null;
    if (
      (!blank(get(r, 'arrived')) && arrived == null) ||
      (!blank(get(r, 'left')) && left == null) ||
      (dl && fixedDriverless == null) ||
      (md && !fixedMode) ||
      (ty && !fixedType) ||
      (far != null && !miles)
    )
      badExtra++;
    const key = name ?? `Truck ${day.size + 1}`;
    day.set(key, {
      id: key,
      carrier: blank(get(r, 'carrier')) ? 'Carrier' : String(get(r, 'carrier')).trim(),
      appt,
      pallets,
      arrived,
      left,
      nights,
      fixedDriverless,
      fixedMode,
      fixedType,
      ...(blank(get(r, 'from')) ? {} : { from: String(get(r, 'from')).trim() }),
      ...(miles ? { miles } : {}),
      rankType: (day.size * 0.754878) % 1,
      rankAv: (day.size * 0.618034) % 1,
      rankDrop: (day.size * 0.414214) % 1,
    });
  }
  if (!full.length) problems.push('There are no rows under the headers.');
  else if (gone === full.length)
    problems.push('Every booking in this file was cancelled or missed. Check the column "Status".');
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
          const { arrived, left, nights, ...rest } = t;
          let stay =
            arrived == null || left == null
              ? null
              : nights == null
                ? (left - arrived + 1440) % 1440 // also across midnight
                : nights * 1440 + left - arrived;
          if (stay != null && (stay <= 0 || stay > LONGEST)) {
            stay = null;
            odd++;
          }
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
  if (!booked) notes.push('There are no booked times in the file, so the actual arrival counts as booked.');
  if (!counted)
    notes.push(
      `There are no pallets in the file, so every truck counts with ${USUAL}. Pallets decide how long a truck takes, so add them if you can.`,
    );
  if (walkins)
    notes.push(
      `${walkins} ${walkins === 1 ? 'truck has' : 'trucks have'} no booked time, so ${walkins === 1 ? 'its' : 'their'} actual arrival counts as booked.`,
    );
  if (gone) notes.push(`${gone} ${gone === 1 ? 'booking was' : 'bookings were'} cancelled or missed, and left out.`);
  if (odd)
    notes.push(
      `${odd} ${odd === 1 ? 'truck' : 'trucks'} left before arriving, or more than ${LONGEST / 60} hours later. ${odd === 1 ? 'Its time is' : 'Their times are'} not used.`,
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

// The days a plan is made for: without weekends and holidays on which only a few trucks come.
export const workdays = days => {
  const counts = days.map(d => d.trucks.length).sort((a, b) => a - b),
    middle = counts[counts.length >> 1];
  return days.filter(d => d.trucks.length >= middle / 2);
};
// n of them, from the whole file and not just its first week
export const across = (days, n) =>
  days.length <= n ? days : Array.from({ length: n }, (_, i) => days[Math.floor(((i + 0.5) * days.length) / n)]);
// trucks a day, on average
export const usual = days =>
  Math.max(1, Math.round(days.reduce((a, d) => a + d.trucks.length, 0) / Math.max(1, days.length)));
// How much more the busiest day brings than a usual one, in %. null: too few days to tell.
export const busiest = days => {
  if (days.length < 10) return null;
  const n = usual(days),
    most = Math.max(...days.map(d => d.trucks.length));
  return { most, more: Math.round((most / n - 1) * 100) };
};
export const typicalDay = all => {
  const days = workdays(all),
    mean = days.reduce((a, d) => a + d.pallets, 0) / days.length;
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
      ROUTES[t.carrier]?.from ?? '',
      ROUTES[t.carrier]?.miles ?? '',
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
  'From',
  'Miles',
  'Site',
];
export const need = f => (f.required ? 'Required' : f.wanted ? 'Useful' : 'Optional');
export const templateXlsx = days =>
  writeXlsx([
    {
      name: 'Receiving',
      headers: HEAD,
      widths: [18, 24, 13, 14, 15, 12, 10, 14, 14, 12, 18, 10, 14],
      rows: sampleRows(days),
    },
    {
      name: 'What to enter',
      headers: ['Column', 'Needed?', 'What to enter', 'Example'],
      widths: [20, 12, 80, 20],
      rows: FIELDS.map(f => [f.label, need(f), f.what, f.example]),
    },
  ]);
const quote = v => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
export const templateCsv = days => [HEAD, ...sampleRows(days)].map(r => r.map(quote).join(',')).join('\r\n') + '\r\n';
