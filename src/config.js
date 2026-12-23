// Every input of the simulator, its default and its allowed range, plus the four starting set-ups.

export const DAY = 24 * 60;   // minutes; the simulated clock runs midnight to midnight

export const DEFAULTS = {
  // trucks
  volume: 40,         // inbound trucks a day
  share: 0,           // % of trucks that are driverless
  avMode: 'drop',     // driverless hand-over: 'drop' the trailer in the yard, or back in and wait at the 'door'
  aroundClock: false, // spread driverless arrivals over 24 h instead of keeping their booked daytime slot
  dropShare: 20,      // % of driver trucks that drop their trailer
  // site
  layout: 'shared',
  doors: 6,
  autoDoors: 3,       // doors reserved for driverless trucks and yard moves (every layout except 'shared')
  stalls: 14,
  yardTractors: 1,
  autoYard: false,    // autonomous yard tractors: they also work outside the shift
  autoGate: false,
  pads: 2,            // launch pads, where a driverless truck is inspected before it returns to the road
  // unloading
  crews: 3,
  shiftStart: 6,
  shiftHours: 16,
  rate: 30,           // pallets an hour, one crew
  robots: 0,
  robotRate: 20,      // pallets an hour, one robot
  // rules and assumptions
  policy: 'smart',    // door queue: 'smart' or 'fcfs'
  driverSpread: 20,   // arrival spread around the appointment, ± min (one standard deviation)
  avSpread: 10,
  late: 10,           // % of driver trucks that hit a long delay
  assist: 5,          // % of driverless docking or parking moves that need remote help
  assistMin: 10,
  gateManual: 5,      // min per truck at a staffed gate
  gateAuto: 0.5,
  launchMin: 30,      // min per pre-departure inspection
  free: 120,          // min on site before detention starts
  detRate: 75,        // $ per hour
  wage: 26.02,        // $ per hour, before benefits
  benefits: 46,       // % of wage
  robotDay: 300,      // $ per robot per day
  yardDay: 350,       // $ per autonomous yard tractor per day
  gateDay: 100,       // $ per day for the automated gate
};

// key: [min, max, step]
export const RANGES = {
  volume: [10, 90, 1], share: [0, 100, 5], dropShare: [0, 100, 5],
  doors: [2, 12, 1], autoDoors: [1, 11, 1], stalls: [2, 16, 1], yardTractors: [1, 4, 1], pads: [1, 3, 1],
  crews: [0, 10, 1], shiftStart: [0, 12, 1], shiftHours: [8, 24, 8], rate: [10, 60, 2], robots: [0, 8, 1], robotRate: [6, 60, 2],
  driverSpread: [0, 60, 5], avSpread: [0, 60, 5], late: [0, 40, 1], assist: [0, 50, 1], assistMin: [2, 60, 1],
  gateManual: [1, 15, 0.5], gateAuto: [0.25, 5, 0.25], launchMin: [0, 60, 5],
  free: [60, 240, 15], detRate: [25, 150, 5], wage: [15, 45, 0.25],
  robotDay: [0, 1000, 25], yardDay: [0, 1000, 25], gateDay: [0, 500, 25],
};

// Four steps from a conventional dock to one that receives around the clock.
// Volume, doors, stalls, rates and rules stay as the user set them, so the steps compare like for like.
export const SETUPS = {
  today: {
    name: 'Today', text: 'Every truck has a driver. Staffed gate, one yard driver, crews on two shifts.',
    set: { share: 0, aroundClock: false, layout: 'shared', autoGate: false, autoYard: false, yardTractors: 1, robots: 0, crews: 3, shiftHours: 16 },
  },
  arrivals: {
    name: 'Driverless trucks, same dock', text: 'Six in ten trucks arrive without a driver, back into a door and wait there. Nothing else changes.',
    set: { share: 60, avMode: 'door', aroundClock: false, layout: 'shared', autoGate: false, autoYard: false, yardTractors: 1, robots: 0, crews: 3, shiftHours: 16 },
  },
  yard: {
    name: 'Drop yard, automated gate', text: 'Driverless trucks drop their trailer day or night and leave. Autonomous yard tractors stage the doors.',
    set: { share: 60, avMode: 'drop', aroundClock: true, layout: 'split', autoGate: true, autoYard: true, yardTractors: 2, robots: 0, crews: 3, shiftHours: 16 },
  },
  lights: {
    name: 'Robots on nights', text: 'The automated yard, plus unloading robots that work all 24 hours beside a smaller crew.',
    set: { share: 60, avMode: 'drop', aroundClock: true, layout: 'split', autoGate: true, autoYard: true, yardTractors: 2, robots: 2, crews: 2, shiftHours: 16 },
  },
};

export const clampSetting = (key, v) => {
  const r = RANGES[key];
  return r ? Math.min(r[1], Math.max(r[0], v)) : v;
};
