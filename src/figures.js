// What the business case is calculated with: how fast driverless trucks come, what things cost, and where each figure is from.
// How fast driverless trucks come to this site: % of its trucks, year by year. A plan to change, not a forecast.
export const RAMPS = {
  slow: { name: 'Slowly', shares: [0, 5, 10, 20, 30] },
  steady: { name: 'Steadily', shares: [5, 15, 30, 50, 70] },
  fast: { name: 'Fast', shares: [15, 40, 65, 85, 100] },
};

export const YEARS = 5;
// Whose money it is. The one with the trucks pays for every hour they spend on site, the others for the hours they are held too long.
export const WHO = {
  shipper: {
    name: 'Shipper',
    text: free => `Carriers bring your freight, and bill you for each hour a truck is held past ${free} minutes.`,
  },
  carrier: { name: 'Carrier', text: () => 'The trucks are yours, so every hour one spends here costs you.' },
  terminal: {
    name: 'Terminal',
    text: free =>
      `You handle trucks for others, and need a price for each one. You pay for each hour it is held past ${free} minutes.`,
  },
};
// kind: 'source' has a link, 'assumption' is a planning figure to replace with your own.
export const FIGURES = {
  growth: { name: 'More trucks each year', value: 3, unit: '%', range: [-10, 25, 1], kind: 'assumption' },
  busy: {
    name: 'More trucks in the busiest weeks',
    value: 25,
    unit: '%',
    range: [0, 80, 5],
    kind: 'assumption',
    text: 'Eight weeks a year, such as the ones before a holiday',
  },
  days: { name: 'Working days a year', value: 300, unit: 'days', range: [200, 365, 5], kind: 'assumption' },
  rate: {
    name: 'Cost of money',
    value: 8,
    unit: '%',
    range: [0, 25, 1],
    kind: 'assumption',
    text: 'What the money would earn elsewhere, a year',
  },
  life: {
    name: 'Life of equipment',
    value: 8,
    unit: 'years',
    range: [3, 20, 1],
    kind: 'assumption',
    text: 'To judge if a purchase is worth it',
  },
  extra: {
    name: 'Design, software and training',
    value: 15,
    unit: '%',
    range: [0, 60, 5],
    kind: 'assumption',
    text: 'On top of every purchase',
  },
  upkeep: {
    name: 'Service and software',
    value: 12,
    unit: '%',
    range: [0, 30, 1],
    kind: 'assumption',
    text: 'Of the price of equipment, a year',
  },
  minds: {
    name: 'Machines one person looks after',
    value: 8,
    unit: '',
    range: [2, 30, 1],
    kind: 'assumption',
    text: 'Day and night. For trucks on the road, 10 is expected first',
    from: 'Kearney and MIT',
    url: 'https://www.freightwaves.com/news/kearney-mit-driverless-truck-cost-parity-2028',
  },
  pace: {
    name: 'New things a site can take on in a year',
    value: 3,
    unit: '',
    range: [1, 9, 1],
    kind: 'assumption',
    text: 'Yard pilots take 12 to 18 months, and 6 to 12 from decision to work',
    from: 'FreightWaves',
    url: 'https://www.freightwaves.com/news/yard-automation-is-here-whats-blocking-adoption',
  },
  truckHour: {
    name: 'An hour of a truck with a driver',
    value: 106.69,
    unit: '$',
    range: [40, 200, 0.01],
    kind: 'source',
    text: 'Average cost of running a truck in the US in 2025',
    from: 'ATRI',
    url: 'https://www.trucknews.com/transportation/cost-to-operate-a-truck-hit-record-2-34-per-mile-in-2025-atri-says/1003218450/',
  },
  driverPart: {
    name: 'Of which the driver',
    value: 44,
    unit: '%',
    range: [0, 80, 1],
    kind: 'source',
    text: '$1.028 of $2.336 a mile. A driverless truck is counted without it',
    from: 'ATRI',
    url: 'https://www.trucknews.com/transportation/cost-to-operate-a-truck-hit-record-2-34-per-mile-in-2025-atri-says/1003218450/',
  },
};
// What things cost to buy. count: how many of them a site has.
export const PRICES = {
  gate: {
    name: 'Automated gate',
    value: 150000,
    kind: 'assumption',
    text: 'Cameras, barriers and check-in for one lane',
    count: c => (c.autoGate ? 1 : 0),
  },
  tractor: {
    name: 'Self-driving tractor',
    value: 400000,
    kind: 'assumption',
    text: 'An electric yard tractor is $300,000 to $350,000 before it drives itself',
    from: 'Transport Topics',
    url: 'https://www.ttnews.com/articles/electric-yard-tractors-cost',
    count: c => (c.autoYard ? c.yardTractors : 0),
  },
  arm: {
    name: 'Robot arm',
    value: 50000,
    kind: 'assumption',
    text: 'Connects trailers. One on each self-driving tractor',
    count: c => (c.autoYard && c.arm ? c.yardTractors : 0),
  },
  yardTruck: {
    name: 'Yard tractor',
    value: 145000,
    kind: 'source',
    text: 'With a driver. A diesel one is $140,000 to $150,000',
    from: 'Transport Topics',
    url: 'https://www.ttnews.com/articles/electric-yard-tractors-cost',
    count: c => (c.autoYard ? 0 : c.yardTractors),
  },
  robot: {
    name: 'Pallet robot',
    value: 200000,
    kind: 'source',
    text: 'The top of the $75,000 to $200,000 range for automated forklifts',
    from: 'Qviro',
    url: 'https://qviro.com/blog/agv-robot-price/',
    count: c => c.robots,
  },
  caseRobot: {
    name: 'Case robot',
    value: 300000,
    kind: 'source',
    text: 'A reported order of about 400 for $120 million, not confirmed by either company',
    from: 'Krona',
    url: 'https://www.kronarobot.com/insights/container-unloading-robots-comparison/',
    count: c => c.caseRobots,
  },
  cart: {
    name: 'Put-away cart',
    value: 85000,
    kind: 'source',
    text: 'The top of the $50,000 to $85,000 range for automated tow vehicles',
    from: 'Qviro',
    url: 'https://qviro.com/blog/agv-robot-price/',
    count: c => c.carts,
  },
  sortRobot: {
    name: 'Sorting robot',
    value: 200000,
    kind: 'assumption',
    text: 'One robot station that sorts pallets by route',
    count: c => (c.lastMile ? c.sortRobots : 0),
  },
  door: {
    name: 'Dock door',
    value: 115000,
    kind: 'source',
    text: 'Adding one to a finished building is $80,000 to $150,000',
    from: 'Terrapin',
    url: 'https://terrapincg.com/news/loading-dock-equipment-cost-per-door-2026',
    count: c => c.doors,
  },
  stall: {
    name: 'Trailer stall',
    value: 25000,
    kind: 'assumption',
    text: 'Paving, drainage and light for one trailer',
    count: c => c.stalls,
  },
  bay: {
    name: 'Van bay',
    value: 20000,
    kind: 'assumption',
    text: 'With a charger',
    count: c => (c.lastMile ? c.vanBays : 0),
  },
};
export const BUILT = ['door', 'stall', 'bay']; // built once: no yearly service on these

// What one of them costs on a working day: its price spread over its life with interest, and its service.
// The costs a day in config.js are these, rounded, so a day and a business case are counted with the same prices.
export function perDay(key, f = defaults()) {
  const life = BUILT.includes(key) ? 20 : f.life,
    r = f.rate / 100,
    a = r ? r / (1 - (1 + r) ** -life) : 1 / life;
  return (f.price[key] * (a * (1 + f.extra / 100) + (BUILT.includes(key) ? 0 : f.upkeep / 100))) / f.days;
}

export const defaults = () => ({
  shares: [...RAMPS.steady.shares],
  who: 'shipper', // see WHO
  ours: false, // follows from who: the trucks are ours, so their time on site is a cost, not the fee for holding them
  start: 'auto', // the site before anything is bought: 'staffed' is a conventional one, 'mine' the one that was set up
  ...Object.fromEntries(Object.entries(FIGURES).map(([k, f]) => [k, f.value])),
  price: Object.fromEntries(Object.entries(PRICES).map(([k, p]) => [k, p.value])),
});

// Valid figures from anything that was saved or shared.
export function cleanFigures(raw) {
  const f = defaults(),
    num = (v, [lo, hi], old) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : old);
  if (!raw || typeof raw !== 'object') return f;
  f.who = Object.hasOwn(WHO, String(raw.who)) ? raw.who : raw.ours === true ? 'carrier' : 'shipper'; // older links only say ours
  f.ours = f.who === 'carrier';
  if (['staffed', 'mine'].includes(raw.start)) f.start = raw.start;
  if (Array.isArray(raw.shares)) f.shares = f.shares.map((v, i) => Math.round(num(raw.shares[i], [0, 100], v)));
  for (const [k, x] of Object.entries(FIGURES)) f[k] = num(raw[k], x.range, x.value);
  for (const [k, p] of Object.entries(PRICES)) f.price[k] = num(raw.price?.[k], [0, 1e7], p.value);
  return f;
}

// Only what was changed, as text for a link. unpack turns it back into valid figures, whatever it is given.
export function packFigures(f) {
  const base = defaults(),
    other = (a, b) =>
      Object.fromEntries(Object.entries(a).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(b[k]))),
    { price, ours, ...rest } = other(f, base);
  return JSON.stringify({ ...rest, ...(price ? { price: other(price, base.price) } : {}) });
}
export function unpackFigures(text) {
  try {
    return cleanFigures(JSON.parse(text));
  } catch {
    return defaults();
  }
}
