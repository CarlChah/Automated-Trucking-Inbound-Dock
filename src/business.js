// Three made-up businesses to try Handoff with. Each has a site, a problem and a question. Their numbers are invented and typical, and belong to nobody.
import { DEFAULTS, SETUPS } from './config.js';
import { RAMPS } from './figures.js';

const site = set => ({ ...DEFAULTS, ...SETUPS.today.set, ...set });

export const BUSINESSES = {
  grocer: {
    name: 'A grocer',
    text: 'One truck in three is held too long, and the carriers send the bill. What can it fix without buying anything?',
    problem:
      '52 trucks a day, most of them cold, come to 8 doors. One in three is held past two hours, and the carriers send the bill.',
    ask: 'free', // a question in answers.js, or 'case'
    cfg: site({
      volume: 52,
      pattern: 'twin',
      reefer: 70,
      floor: 5,
      dropShare: 10,
      doors: 8,
      stalls: 14,
      crews: 5,
      lifts: 4,
      sorters: 4,
      lastMile: 30,
      fleet: 'box',
      vanBays: 10,
    }),
    figures: { who: 'shipper', shares: [0, 5, 15, 30, 50], start: 'mine' },
  },
  carrier: {
    name: 'A trucking company',
    text: '26 of its own trucks a day come in from 280 miles away. How many would it need without drivers in them?',
    problem:
      '26 of its own trucks a day come in from 280 miles away. Drivers have to rest on that route, and every hour at the site is an hour off the road.',
    ask: 'route',
    cfg: site({
      volume: 26,
      reefer: 0,
      floor: 15,
      dropShare: 30,
      doors: 6,
      stalls: 12,
      crews: 4,
      lifts: 2,
      sorters: 5,
      lastMile: 80,
      fleet: 'van',
      vanBays: 10,
      routeMiles: 280,
    }),
    figures: { who: 'carrier', shares: RAMPS.fast.shares, start: 'mine' },
  },
  terminal: {
    name: 'A terminal operator',
    text: 'It moves freight from long-haul trucks to vans for other companies. What should it charge a driverless fleet?',
    problem:
      '40 trucks a day hand over freight for other companies. Driverless fleets are asking for a price, and it does not know what a truck costs to handle.',
    ask: 'case',
    question: 'What should it charge for a truck?',
    cfg: site({
      volume: 40,
      pattern: 'twin',
      reefer: 10,
      floor: 10,
      dropShare: 40,
      doors: 8,
      stalls: 16,
      crews: 4,
      lifts: 3,
      sorters: 5,
      lastMile: 80,
      fleet: 'auto',
      vanBays: 14,
    }),
    figures: { who: 'terminal', shares: RAMPS.fast.shares, start: 'mine' },
  },
};
