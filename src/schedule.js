// The day's trucks: a seeded sample day, the driverless mix applied to it, and arrival times around the appointments.
import { DAY, PATTERNS, THREATS } from './config.js';

export function rng(seed) {
  // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gauss = R => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());

const CARRIERS = [
  'Northline Freight',
  'Riverbend Transport',
  'Maple Truckload',
  'Boreal Logistics',
  'Eastgate Cartage',
  'Summit Haulage',
  'Laurentide Express',
  'Atlas Route',
];
// Where each of them comes from in the made-up days, and how far that is.
export const ROUTES = {
  'Northline Freight': { from: 'Harbor terminal', miles: 480 },
  'Riverbend Transport': { from: 'Packaging plant', miles: 90 },
  'Maple Truckload': { from: 'Central factory', miles: 640 },
  'Boreal Logistics': { from: 'Cold store', miles: 320 },
  'Eastgate Cartage': { from: 'Local suppliers', miles: 35 },
  'Summit Haulage': { from: 'Paper mill', miles: 780 },
  'Laurentide Express': { from: 'Parts plant', miles: 210 },
  'Atlas Route': { from: 'Western factory', miles: 1040 },
};

// The rank fields decide which trucks convert first, so raising a share only ever adds trucks to the group.
export function sampleDay(seed, volume, pattern = 'morning') {
  const R = rng(seed),
    hours = PATTERNS[pattern].hours,
    total = hours.reduce((a, b) => a + b, 0),
    list = [];
  for (let i = 0; i < volume; i++) {
    let x = ((i + R()) / volume) * total,
      h = 0;
    while (h < 23 && x > hours[h]) x -= hours[h++];
    list.push({
      appt: Math.min(DAY - 15, Math.round((h * 60 + Math.min(1, x / (hours[h] || 1)) * 60) / 15) * 15),
      carrier: CARRIERS[Math.floor(R() * CARRIERS.length)],
      pallets: 18 + Math.floor(R() * 13),
      rankAv: R(),
      rankDrop: R(),
      rankType: R(),
    });
  }
  list.sort((a, b) => a.appt - b.appt);
  list.forEach((t, i) => {
    t.id = `IN-${String(i + 1).padStart(2, '0')}`;
  });
  return list;
}

// The same day with more or fewer trucks: some are left out, or some come twice, up to half an hour apart.
export function resizeDay(base, volume, seed) {
  const R = rng(seed + 77),
    mixed = base
      .map(t => [R(), t])
      .sort((a, b) => a[0] - b[0])
      .map(x => x[1]),
    out = mixed.slice(0, volume);
  while (out.length < volume && base.length) {
    const t = mixed[out.length % mixed.length];
    out.push({
      ...t,
      id: `${t.id}/${Math.floor(out.length / mixed.length) + 1}`,
      appt: Math.max(0, Math.min(DAY - 15, t.appt + Math.round((R() - 0.5) * 4) * 15)),
      rankAv: R(),
      rankDrop: R(),
      rankType: R(),
    });
  }
  return out.sort((a, b) => a.appt - b.appt || a.id.localeCompare(b.id));
}

// Decide which trucks are driverless, which drop their trailer and what they carry. Trucks whose file says so keep what the file says.
export function applyMix(base, cfg) {
  const top = (list, rank, pct) =>
    new Set([...list].sort((a, b) => a[rank] - b[rank]).slice(0, Math.round((list.length * pct) / 100)));
  const open = base.filter(t => t.fixedDriverless == null),
    av = top(open, 'rankAv', cfg.share);
  for (const t of base) if (t.fixedDriverless) av.add(t);
  const drivers = base.filter(t => !av.has(t)),
    drops = top(
      drivers.filter(t => t.fixedMode == null),
      'rankDrop',
      cfg.dropShare,
    );
  const untyped = base.filter(t => t.fixedType == null),
    cold = top(untyped, 'rankType', cfg.reefer);
  const loose = new Set(
    untyped
      .filter(t => !cold.has(t))
      .sort((a, b) => b.rankType - a.rankType)
      .slice(0, Math.round((untyped.length * cfg.floor) / 100)),
  );
  const slots = cfg.aroundClock ? clockSlots(base, av) : null,
    booked = base.filter(t => !slots || !av.has(t)),
    even = cfg.level ? levelSlots(booked, cfg) : cfg.cap ? cappedSlots(booked, cfg) : null;
  return base
    .map(t => {
      const driverless = av.has(t);
      return {
        id: t.id,
        carrier: t.carrier,
        pallets: t.pallets,
        driverless,
        type: t.fixedType ?? (cold.has(t) ? 'reefer' : loose.has(t) ? 'floor' : 'dry'),
        mode: driverless
          ? cfg.avMode === 'drop'
            ? 'drop'
            : 'live'
          : (t.fixedMode ?? (drops.has(t) ? 'drop' : 'live')),
        fixedOffset: t.fixedOffset ?? null,
        booked: t.appt,
        appt: slots?.get(t) ?? even?.get(t) ?? t.appt,
      };
    })
    .sort((a, b) => a.appt - b.appt || a.id.localeCompare(b.id));
}

// Even spacing over 24 h, keeping the trucks in their booked order.
function clockSlots(base, av) {
  const list = base.filter(t => av.has(t)).sort((a, b) => a.appt - b.appt);
  return new Map(list.map((t, i) => [t, (Math.round(((i + 0.5) * DAY) / list.length / 15) * 15) % DAY]));
}

// The same number of trucks every hour, from the start of the shift to an hour and a half before its end.
function levelSlots(list, cfg) {
  const span = cfg.shiftHours === 24 ? DAY : cfg.shiftHours * 60 - 90,
    order = [...list].sort((a, b) => a.appt - b.appt);
  return new Map(
    order.map((t, i) => [t, (cfg.shiftStart * 60 + Math.round(((i + 0.5) * span) / order.length / 5) * 5) % DAY]),
  );
}

// The hours a truck can be moved to: while the crews are there, and not in their last hour and a half.
export const openHours = ({ shiftStart, shiftHours }) =>
  Array.from({ length: 24 }, (_, h) => h).filter(
    h => (h - shiftStart + 24) % 24 < (shiftHours === 24 ? 24 : shiftHours - 1.5),
  );

// No more than so many trucks an hour: those that are too many in an hour go to the nearest hour with room while the crews are there.
// The rest keep their time. Without enough room for all, the last ones share the hours that have the fewest.
export function cappedSlots(list, { cap, shiftStart, shiftHours }) {
  const hours = Array.from({ length: 24 }, () => []),
    out = new Map(),
    open = openHours({ shiftStart, shiftHours });
  for (const t of [...list].sort((a, b) => a.appt - b.appt || a.id.localeCompare(b.id)))
    hours[Math.floor(t.appt / 60) % 24].push(t);
  const extra = [];
  for (const h of hours.keys()) while (hours[h].length > cap) extra.push([h, hours[h].pop()]);
  for (const [from, t] of extra.sort((a, b) => a[0] - b[0])) {
    const far = h => Math.abs(h - from),
      free = open.filter(h => hours[h].length < cap),
      to = (free.length ? free : open).reduce((a, b) =>
        (free.length ? far(b) - far(a) : hours[b].length - hours[a].length || far(b) - far(a)) < 0 ? b : a,
      );
    hours[to].push(t);
    out.set(t, to * 60 + (t.appt % 60));
  }
  return out;
}

// Draw arrival offsets and the day's surprises. A truck whose real arrival is known keeps it. Each truck has its own stream, so changing one truck leaves the rest alone.
export function drawDay(trucks, cfg, seed) {
  return trucks.map(t => {
    let h = seed >>> 0;
    for (const c of t.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const R = rng(h),
      z = gauss(R),
      slow = R() * 100 < cfg.late,
      extra = 30 + R() * 90,
      help = R() * 100 < cfg.assist;
    const luck = R(),
      qc = R() * 100 < cfg.qc,
      fault = R() * 100 < cfg.fault,
      noShow = R() * 100 < cfg.noShow && t.fixedOffset == null;
    const risk = R() * 100 < cfg.threat,
      kinds = Object.keys(THREATS),
      threat = t.driverless && risk ? kinds[Math.floor(R() * kinds.length)] : null;
    const offset =
      t.fixedOffset != null
        ? t.fixedOffset
        : t.driverless
          ? z * cfg.avSpread
          : z * cfg.driverSpread + (slow ? extra : 0);
    return {
      ...t,
      arrive: t.appt + offset,
      assist: t.driverless && help ? cfg.assistMin : 0,
      luck,
      qc,
      fault,
      noShow,
      threat,
    };
  });
}
