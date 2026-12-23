// The day's trucks: a seeded sample day, the driverless mix applied to it, and arrival times around the appointments.
import { DAY } from './config.js';

export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = R => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());

const CARRIERS = ['Northline Freight', 'Riverbend Transport', 'Maple Truckload', 'Boreal Logistics', 'Eastgate Cartage', 'Summit Haulage', 'Laurentide Express', 'Atlas Route'];
// bookings by hour, 05:00 to 20:00: a morning peak and a smaller one after lunch
const PROFILE = [2, 5, 8, 9, 9, 8, 6, 4, 6, 6, 5, 4, 3, 2, 1];

// rankAv and rankDrop decide which trucks convert first, so raising a share only ever adds trucks to the group.
export function sampleDay(seed, volume) {
  const R = rng(seed), total = PROFILE.reduce((a, b) => a + b, 0), list = [];
  for (let i = 0; i < volume; i++) {
    let x = (i + R()) / volume * total, h = 0;
    while (h < PROFILE.length - 1 && x > PROFILE[h]) x -= PROFILE[h++];
    list.push({
      appt: Math.round(((5 + h) * 60 + Math.min(1, x / PROFILE[h]) * 60) / 15) * 15,
      carrier: CARRIERS[Math.floor(R() * CARRIERS.length)], pallets: 18 + Math.floor(R() * 13), rankAv: R(), rankDrop: R(),
    });
  }
  list.sort((a, b) => a.appt - b.appt);
  list.forEach((t, i) => { t.id = `IN-${String(i + 1).padStart(2, '0')}`; });
  return list;
}

// Decide which trucks are driverless and which drop their trailer. Trucks whose file says so keep what the file says.
export function applyMix(base, cfg) {
  const top = (list, rank, pct) => new Set([...list].sort((a, b) => a[rank] - b[rank]).slice(0, Math.round(list.length * pct / 100)));
  const open = base.filter(t => t.fixedDriverless == null), av = top(open, 'rankAv', cfg.share);
  for (const t of base) if (t.fixedDriverless) av.add(t);
  const drivers = base.filter(t => !av.has(t)), drops = top(drivers.filter(t => t.fixedMode == null), 'rankDrop', cfg.dropShare);
  const slots = cfg.aroundClock ? clockSlots(base, av) : null;
  return base.map(t => {
    const driverless = av.has(t);
    return {
      id: t.id, carrier: t.carrier, pallets: t.pallets, driverless,
      mode: driverless ? (cfg.avMode === 'drop' ? 'drop' : 'live') : t.fixedMode ?? (drops.has(t) ? 'drop' : 'live'),
      booked: t.appt, appt: slots && slots.has(t) ? slots.get(t) : t.appt,
    };
  }).sort((a, b) => a.appt - b.appt || a.id.localeCompare(b.id));
}
// Even spacing over 24 h, keeping the trucks in their booked order.
function clockSlots(base, av) {
  const list = base.filter(t => av.has(t)).sort((a, b) => a.appt - b.appt);
  return new Map(list.map((t, i) => [t, Math.round((i + 0.5) * DAY / list.length / 15) * 15 % DAY]));
}

// Draw arrival offsets and remote-assist events. Each truck has its own stream, so changing one truck leaves the rest alone.
export function drawDay(trucks, cfg, seed) {
  return trucks.map(t => {
    let h = seed >>> 0; for (const c of t.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const R = rng(h), z = gauss(R), slow = R() * 100 < cfg.late, extra = 30 + R() * 90, help = R() * 100 < cfg.assist;
    const offset = t.driverless ? z * cfg.avSpread : z * cfg.driverSpread + (slow ? extra : 0);
    return { ...t, arrive: t.appt + offset, assist: t.driverless && help ? cfg.assistMin : 0 };
  });
}
