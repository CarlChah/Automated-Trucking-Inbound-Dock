// Every input of the simulator, its default and its allowed range, plus the starting set-ups and the freight and weather choices.

export const DAY = 24 * 60; // minutes; the simulated clock runs midnight to midnight

export const DEFAULTS = {
  // trucks
  volume: 40, // inbound trucks a day
  pattern: 'morning', // when they are booked, see PATTERNS
  level: false, // spread the bookings evenly over the crew hours
  cap: 0, // no more than this many trucks are booked in an hour; 0: no limit
  share: 0, // % of trucks that are driverless
  avMode: 'drop', // driverless hand-over: 'drop' the trailer in the yard, or back in and wait at the 'door'
  aroundClock: false, // spread driverless arrivals over 24 h instead of keeping their booked daytime slot
  dropShare: 20, // % of driver trucks that drop their trailer
  reefer: 15, // % refrigerated: a temperature check at the door, and a limit on how long they may wait
  floor: 10, // % floor-loaded: loose cases instead of pallets
  outbound: 0, // % of emptied trailers that are loaded again at the same door before they leave
  outPallets: 20, // pallets on each of those loads
  // the link between driverless trucks and the dock
  link: true, // trucks share their arrival time and the dock tells them when to come
  security: 'strict', // see SECURITY
  threat: 3, // % of driverless arrivals with something wrong
  reviewMin: 15, // min for a person to look at a truck that failed a check, remotely
  // site
  layout: 'shared',
  doors: 6,
  autoDoors: 3, // doors reserved for driverless trucks and yard moves (every layout except 'shared')
  stalls: 14,
  yardTractors: 1,
  autoYard: false, // autonomous yard tractors: they also work outside the shift
  arm: true, // vehicles without a driver connect trailers with their own robot arm; otherwise a person in the yard does it
  yardHands: 1, // how many of those people are at work at the same time
  nightHands: false, // they work day and night, not only on the shift of the crews
  autoGate: false,
  pads: 2, // launch pads, where a driverless truck is inspected before it returns to the road
  staging: 200, // pallets that fit on the floor behind the doors
  // last mile: freight that goes straight out again on a van
  lastMile: 50, // % of the freight; the rest goes into storage
  fleet: 'van', // see FLEETS
  waves: 'steady', // when the vans leave, see WAVES
  vanBays: 10,
  sorters: 4, // people who sort freight by route, on the same shift as the crews
  sortRate: 10, // pallets an hour, one person
  sortRobots: 0, // sorting robots
  sortRobotRate: 18, // pallets an hour, one robot
  // people and robots
  crews: 4,
  roster: '', // when each crew starts, such as 6,6,10,14, for eight hours each. Empty: all of them on the whole shift
  shiftStart: 6,
  shiftHours: 16,
  breaks: true, // 15 + 30 + 15 min in every 8 hours, half the crews at a time
  rate: 30, // pallets an hour, one crew
  caseRate: 400, // loose cases an hour, one crew
  robots: 0, // pallet robots
  robotRate: 20, // pallets an hour, one robot
  caseRobots: 0, // case robots, for floor-loaded trailers
  caseRobotRate: 600, // loose cases an hour, one robot
  lifts: 3, // forklift drivers who put pallets away, on the same shift as the crews
  liftRate: 25, // pallets an hour, one driver
  carts: 0, // self-driving carts that put pallets away at all hours
  cartRate: 12, // pallets an hour, one cart
  // a day that goes wrong
  weather: 'clear',
  stormStart: 9,
  stormHours: 6,
  doorsDown: 0, // doors out of service from 09:00 to 13:00
  late: 10, // % of driver trucks that hit a long delay
  noShow: 2, // % of trucks that never come
  qc: 5, // % of trailers opened for a full quality check
  qcMin: 25,
  fault: 6, // % of robot trailers where the robot stops and needs a person
  faultMin: 15,
  // rules and assumptions
  policy: 'smart', // door queue: 'smart' or 'fcfs'
  driverSpread: 20, // arrival spread around the appointment, ± min (one standard deviation)
  avSpread: 10,
  assist: 5, // % of driverless docking or parking moves that need remote help
  assistMin: 10,
  // careful driving: how a self-driving truck, yard tractor or van moves around the site
  avPace: 75, // % of the speed a driver uses in the yard
  avGap: 10, // ft of extra room it keeps from anything else that moves
  footfall: 12, // people an hour who cross a truck lane while the crews are there; a quarter of that at other times
  avStop: 25, // s it stands still each time, until the person is well clear
  routeMiles: 240,
  routeSpeed: 55,
  uptime: 90, // the route its trucks drive: miles one way, mph with stops, and % of the day a truck can work
  gateManual: 5, // min per truck at a staffed gate
  gateAuto: 0.5,
  launchMin: 30, // min per pre-departure inspection
  reeferMax: 120, // min a refrigerated trailer may wait before unloading starts
  free: 120, // min on site before detention starts
  detRate: 75, // $ per hour
  wage: 26.02, // $ per hour, before benefits
  benefits: 46, // % of wage
  // The costs a day are the prices in figures.js spread over the life of each thing, with interest and service.
  robotDay: 250, // $ per unloading robot per day, between a pallet robot and a case robot
  cartDay: 90, // $ per self-driving cart per day
  tractorDay: 155, // $ per yard tractor with a driver per day, without the driver
  yardDay: 425, // $ per autonomous yard tractor per day
  armDay: 50, // $ per robot arm on such a tractor per day; the arms on the trucks belong to the fleet
  gateDay: 160, // $ per day for the automated gate
  doorDay: 45, // $ per dock door per day
  stallDay: 10, // $ per yard stall per day
  sortDay: 215, // $ per sorting robot per day
  bayDay: 8, // $ per van bay per day
};

// key: [min, max, step]
export const RANGES = {
  volume: [10, 90, 1],
  cap: [0, 12, 1],
  threat: [0, 30, 1],
  reviewMin: [5, 60, 5],
  share: [0, 100, 5],
  dropShare: [0, 100, 5],
  reefer: [0, 100, 5],
  floor: [0, 100, 5],
  outbound: [0, 100, 5],
  outPallets: [4, 30, 1],
  doors: [2, 12, 1],
  autoDoors: [1, 11, 1],
  stalls: [2, 16, 1],
  yardTractors: [1, 4, 1],
  yardHands: [1, 6, 1],
  pads: [1, 3, 1],
  staging: [60, 600, 20],
  crews: [0, 10, 1],
  shiftStart: [0, 12, 1],
  shiftHours: [8, 24, 8],
  rate: [10, 60, 2],
  caseRate: [100, 800, 25],
  robots: [0, 8, 1],
  robotRate: [6, 60, 2],
  caseRobots: [0, 6, 1],
  caseRobotRate: [200, 1000, 50],
  lifts: [0, 12, 1],
  liftRate: [8, 50, 1],
  carts: [0, 20, 1],
  cartRate: [4, 30, 1],
  stormStart: [0, 20, 1],
  stormHours: [1, 12, 1],
  doorsDown: [0, 6, 1],
  late: [0, 40, 1],
  noShow: [0, 20, 1],
  qc: [0, 50, 1],
  qcMin: [5, 90, 5],
  fault: [0, 40, 1],
  faultMin: [2, 60, 1],
  driverSpread: [0, 60, 5],
  avSpread: [0, 60, 5],
  assist: [0, 50, 1],
  assistMin: [2, 60, 1],
  avPace: [40, 100, 5],
  avGap: [0, 40, 5],
  footfall: [0, 60, 2],
  avStop: [5, 120, 5],
  routeMiles: [50, 1000, 10],
  routeSpeed: [35, 70, 1],
  uptime: [50, 100, 1],
  gateManual: [1, 15, 0.5],
  gateAuto: [0.25, 5, 0.25],
  launchMin: [0, 60, 5],
  reeferMax: [30, 480, 15],
  free: [60, 240, 15],
  detRate: [25, 150, 5],
  wage: [15, 45, 0.25],
  benefits: [0, 80, 1],
  robotDay: [0, 1000, 10],
  cartDay: [0, 500, 10],
  tractorDay: [0, 500, 5],
  yardDay: [0, 1000, 25],
  armDay: [0, 300, 10],
  gateDay: [0, 500, 10],
  doorDay: [0, 300, 5],
  stallDay: [0, 60, 1],
  sortDay: [0, 1000, 5],
  bayDay: [0, 150, 1],
  lastMile: [0, 100, 5],
  vanBays: [2, 16, 1],
  sorters: [0, 14, 1],
  sortRate: [4, 30, 1],
  sortRobots: [0, 8, 1],
  sortRobotRate: [6, 60, 2],
};

// Four steps from a conventional site to one with nobody on the floor.
// Volume, freight, doors, stalls, rates and rules stay as the user set them, so the steps compare like for like.
const STAFFED = {
  layout: 'shared',
  autoGate: false,
  autoYard: false,
  yardTractors: 1,
  arm: false,
  yardHands: 1,
  robots: 0,
  caseRobots: 0,
  crews: 4,
  roster: '',
  lifts: 3,
  carts: 0,
  sorters: 4,
  sortRobots: 0,
  fleet: 'van',
  shiftHours: 16,
  footfall: 16,
};

export const SETUPS = {
  today: {
    name: 'Conventional site',
    text: 'Drivers in every truck, people at the gate, in the yard and on the floor.',
    set: { ...STAFFED, share: 0, aroundClock: false, link: false },
  },
  lane: {
    name: 'First driverless lane',
    text: 'Four in ten trucks come without a driver, and wait at a door.',
    set: { ...STAFFED, share: 40, avMode: 'door', aroundClock: false, link: true, autoGate: true },
  },
  hub: {
    name: 'Driverless hub',
    text: 'Most trucks drop a trailer, the yard drives itself, and robots help a small crew.',
    set: {
      share: 80,
      avMode: 'drop',
      aroundClock: true,
      link: true,
      layout: 'split',
      autoGate: true,
      autoYard: true,
      yardTractors: 2,
      arm: true,
      robots: 2,
      caseRobots: 1,
      crews: 2,
      lifts: 2,
      carts: 4,
      sorters: 1,
      sortRobots: 2,
      fleet: 'van',
      shiftHours: 16,
      footfall: 8,
    },
  },
  dark: {
    name: 'Lights-out hub',
    text: 'No drivers and nobody on the floor. Everything runs itself, day and night.',
    set: {
      share: 100,
      avMode: 'drop',
      aroundClock: true,
      link: true,
      layout: 'shared',
      autoGate: true,
      autoYard: true,
      yardTractors: 2,
      arm: true,
      robots: 3,
      caseRobots: 1,
      crews: 0,
      lifts: 0,
      carts: 7,
      sorters: 0,
      sortRobots: 3,
      fleet: 'auto',
      shiftHours: 16,
      footfall: 2,
    },
  },
};

// What takes the freight the last miles. pallets: what fits, counted in inbound pallets. min: loading time when full.
export const FLEETS = {
  van: { name: 'Electric vans', text: 'A driver loads', pallets: 4, min: 18 },
  auto: { name: 'Driverless vans', text: 'Robots load', pallets: 4, min: 14 },
  box: { name: 'Box trucks', text: 'A driver loads', pallets: 12, min: 30 },
};

// When vans leave. from: start of each block. A block sends one full set of bays at a time until its share is gone. steady: evenly from and to.
export const WAVES = {
  steady: { name: 'All day', text: 'Vans leave as freight is ready', steady: [6 * 60, 22 * 60] },
  twice: { name: 'Two waves', text: 'From 08:00 and from 14:30', from: [8 * 60, 14.5 * 60] },
  morning: { name: 'Morning wave', text: 'Everything leaves from 08:00', from: [8 * 60] },
};

// What the building receives.
export const FREIGHT = {
  mixed: { name: 'Mixed retail', text: 'Mostly dry pallets', set: { reefer: 15, floor: 10 } },
  grocery: { name: 'Grocery', text: 'Mostly refrigerated', set: { reefer: 70, floor: 5 } },
  parcel: { name: 'E-commerce', text: 'Many loose cases', set: { reefer: 0, floor: 60 } },
  dry: { name: 'Dry goods', text: 'Pallets only', set: { reefer: 0, floor: 0 } },
};

// Bookings by hour, midnight to midnight, as relative weights.
export const PATTERNS = {
  morning: { name: 'Morning peak', hours: [0, 0, 0, 0, 0, 2, 5, 8, 9, 9, 8, 6, 4, 6, 6, 5, 4, 3, 2, 1, 0, 0, 0, 0] },
  steady: { name: 'Steady day', hours: [0, 0, 0, 0, 0, 0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0, 0] },
  twin: { name: 'Two peaks', hours: [0, 0, 0, 0, 0, 2, 7, 9, 7, 4, 2, 1, 2, 4, 7, 9, 7, 4, 2, 1, 0, 0, 0, 0] },
  night: { name: 'Overnight', hours: [8, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 3, 4, 5, 6, 7, 8] },
};

// pace: yard speed against a dry day. delay: average extra minutes for a truck due during the bad weather.
// hold: driverless trucks do not run in it; they wait and come once it clears.
export const WEATHER = {
  clear: { name: 'Clear', pace: 1, delay: 0, hold: false, text: 'A normal day.' },
  rain: {
    name: 'Heavy rain',
    pace: 0.8,
    delay: 12,
    hold: false,
    text: 'Everyone drives slower and arrives a little late.',
  },
  fog: {
    name: 'Dense fog',
    pace: 0.7,
    delay: 20,
    hold: true,
    text: 'Driverless trucks stop until it lifts, then come together.',
  },
  snow: {
    name: 'Snowstorm',
    pace: 0.55,
    delay: 45,
    hold: true,
    text: 'Drivers run late. Driverless trucks stop until it clears.',
  },
};

export const CASES = 40; // loose cases that take the place of one pallet
export const TYPES = { dry: 'Dry pallets', reefer: 'Refrigerated', floor: 'Floor-loaded' };

// What the dock checks before it opens the gate to a driverless truck. `min` is the time it takes.
export const CHECKS = {
  identity: {
    name: 'Identity',
    text: 'The truck signs with its own key, and a fleet the dock trusts vouches for that key.',
  },
  fresh: { name: 'Fresh message', text: 'Signed in the last minute and never seen before, so a copy is useless.' },
  booking: { name: 'Booking', text: 'The load, the trailer number and the time slot match a confirmed booking.' },
  route: { name: 'Route', text: 'The truck kept to its planned route and really is at the gate.' },
  seal: { name: 'Seal', text: 'The electronic seal has been closed since the trailer was loaded.' },
  health: { name: 'Truck health', text: 'Approved driving software and no open safety fault.' },
};

export const SECURITY = {
  basic: {
    name: 'Booking only',
    min: 0.1,
    checks: ['booking'],
    text: 'Reads the load number. Fast, and easy to fool.',
  },
  standard: {
    name: 'Signed identity',
    min: 0.3,
    checks: ['identity', 'fresh', 'booking'],
    text: 'Proves who the truck is.',
  },
  strict: {
    name: 'Full check',
    min: 0.6,
    checks: Object.keys(CHECKS),
    text: 'Also proves where it has been and that nobody opened it.',
  },
};

// What can be wrong with a truck, and the check that finds it. A stranger is not one of the day's deliveries.
export const THREATS = {
  clone: { check: 'identity', stranger: true, text: 'claims to be a known truck, but its signature is wrong' },
  replay: { check: 'fresh', stranger: true, text: 'shows a gate message copied from another truck' },
  detour: { check: 'route', text: 'left its planned route on the way' },
  seal: { check: 'seal', text: 'has a seal that was opened on the way' },
  fault: { check: 'health', text: 'reports a sensor fault' },
};

// Things a person can throw at the dock while it runs.
export const EVENTS = {
  fake: { name: 'Send a fake truck', text: 'A stranger with a copied identity tries to get in.' },
  seal: { name: 'Break a seal', text: 'The next driverless truck arrives with an opened seal.' },
  link: { name: 'Cut the fleet link', text: 'For 1 hour trucks cannot share arrival times and are checked by hand.' },
  storm: { name: 'Start a snowstorm', text: 'Three hours of snow begin now.' },
  door: { name: 'Break a door', text: 'One door closes for 2 hours.' },
  robot: { name: 'Stop a robot', text: 'One unloading robot, or a crew if there is none, is out for 1 hour.' },
  rush: { name: 'Add a rush load', text: 'An urgent truck arrives in 10 minutes and goes first.' },
};

export const clampSetting = (key, v) => {
  const r = RANGES[key];
  if (!r) return v;
  return Number.isFinite(+v) ? Math.min(r[1], Math.max(r[0], +v)) : DEFAULTS[key];
};

// The hours at which crews start, when they do not all work the whole shift. It only holds as long as it fits the rest:
// as many crews at once as the set-up says, and all of them inside the shift. After any other change everyone works the shift again.
export const TEAM = 480; // minutes
export const since = (h, from) => (((h - from) % 24) + 24) % 24;
export const atOnce = starts => Math.max(...starts.map(h => starts.filter(s => since(h, s) < TEAM / 60).length));
export function rosterOf({ roster, crews, shiftStart, shiftHours }) {
  if (!roster) return null;
  const starts = roster.split(',').map(Number),
    inside = shiftHours === 24 || starts.every(h => since(h, shiftStart) <= shiftHours - TEAM / 60);
  return inside && atOnce(starts) === crews ? starts : null;
}
// The whole shift as teams of eight hours: where changing it begins.
export const wholeShift = ({ crews, shiftStart, shiftHours }) =>
  Array.from({ length: (shiftHours * 60) / TEAM }, (_, i) =>
    Array(crews).fill((shiftStart + (i * TEAM) / 60) % 24),
  ).flat();
// The settings that give crews these starts.
export const startsAt = (cfg, starts) => ({
  crews: atOnce(starts),
  roster: [...starts].sort((a, b) => since(a, cfg.shiftStart) - since(b, cfg.shiftStart)).join(),
});
// How many crews are at work in each hour of the day.
export function crewsAt(cfg) {
  const starts = rosterOf(cfg);
  return Array.from({ length: 24 }, (_, h) =>
    starts
      ? starts.filter(s => since(h, s) < TEAM / 60).length
      : since(h, cfg.shiftStart) < cfg.shiftHours
        ? cfg.crews
        : 0,
  );
}
const ROSTER = /^([01]?\d|2[0-3])(,([01]?\d|2[0-3])){0,29}$/;

// A full, valid configuration from anything: saved settings, a shared link, or a partial set.
export function cleanConfig(raw = {}) {
  const options = {
    layout: ['shared', 'split', 'corner'],
    fleet: Object.keys(FLEETS),
    waves: Object.keys(WAVES),
    avMode: ['drop', 'door'],
    policy: ['smart', 'fcfs'],
    pattern: Object.keys(PATTERNS),
    weather: Object.keys(WEATHER),
    security: Object.keys(SECURITY),
  };
  const cfg = Object.fromEntries(
    Object.entries(DEFAULTS).map(([key, base]) => {
      const v = raw[key];
      if (v == null) return [key, base];
      if (key === 'roster') return [key, typeof v === 'string' && ROSTER.test(v) ? v : base];
      if (options[key]) return [key, options[key].includes(v) ? v : base];
      return [key, typeof base === 'boolean' ? v === true || v === 'true' : clampSetting(key, v)];
    }),
  );
  return rosterOf(cfg) ? cfg : { ...cfg, roster: '' };
}
