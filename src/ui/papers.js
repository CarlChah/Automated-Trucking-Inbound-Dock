// Three papers that start the work: what to look at in the yard, what to ask suppliers for, and what to agree with the trucking company.
import { MACHINES, bought } from '../case.js';
import { CHECKS, DEFAULTS, SECURITY } from '../config.js';
import { buildDay } from '../score.js';
import { DockSim } from '../sim.js';
import { paper, safe } from './brief.js';

const whole = v => Math.round(v).toLocaleString('en-US');
const mins = m =>
  m < 1 ? `${Math.round(m * 60)} seconds` : m < 100 ? `${Math.round(m)} minutes` : `${+(m / 60).toFixed(1)} hours`;
const hour = v => `${String(v % 24).padStart(2, '0')}:00`;
const table = (head, rows) =>
  `<div class="box"><table><thead><tr>${head.map(x => `<th>${safe(x)}</th>`).join('')}</tr></thead><tbody>${rows
    .map(r => `<tr>${r.map((x, i) => (i ? `<td>${x}</td>` : `<th><b>${x}</b></th>`)).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
const list = rows => `<ol>${rows.map(x => `<li>${x}</li>`).join('')}</ol>`;

/* ---------- to take outside ---------- */
const FROM = {
  yard: ['Designing for yard automation', 'https://www.sdcexec.com/21497473'],
  block: [
    'What blocks yard automation',
    'https://www.freightwaves.com/news/yard-automation-is-here-whats-blocking-adoption',
  ],
  land: [
    'Terminals for driverless trucks',
    'https://www.freightwaves.com/news/landing-and-launching-terminals-for-autonomous-trucks-getting-closer',
  ],
  court: ['Loading dock design', 'https://ritehite.com/en/am/news/2012/blog/loading-dock-design-pt2'],
  access: ['Dock access', 'https://www.bluegiant.com/architects/planning-and-design/dock-access/'],
  floor: ['Preparing for mobile robots', 'https://www.robotics247.com/article/prepare_facility_mobile_robots/Omron'],
};

// What no simulation can see, and the year of the plan that needs it. → [{ how, list: [{ text, by, from }] }]
export function yardWalk(c) {
  const rows = c.steps.rows,
    end = rows.at(-1).cfg,
    first = test => {
      const i = rows.findIndex((r, k) => test({ ...DEFAULTS, ...r.cfg }, c.years[k]));
      return i < 0 ? null : i + 1;
    },
    truck = first((_, y) => y.share > 0),
    dropped = first((x, y) => y.share > 0 && x.avMode === 'drop'),
    yard = first(x => x.autoYard),
    drives = [truck, yard].filter(Boolean).sort()[0] ?? null, // anything outside without a driver
    inside = first(x => x.robots + x.caseRobots + x.carts + x.sortRobots > 0),
    machines = end.robots + end.caseRobots + end.carts + end.sortRobots + (end.autoYard ? end.yardTractors : 0),
    line = Math.ceil(Math.max(...rows.map(r => r.k.care.queue))),
    n = (v, one) => `${v} ${one}${v === 1 ? '' : 's'}`;
  return [
    {
      how: 'With a tape measure',
      list: [
        {
          text: 'From the doors to the next fence, curb or parked trailer it is 165 feet or more. That is for trucks of 75 feet and doors 12 feet apart.',
          by: truck,
          from: 'court',
        },
        {
          text: 'The gate is 16 feet wide for one lane, or 30 for two. Lanes are 14 feet wide one way, or 26 both ways.',
          by: drives,
          from: 'access',
        },
        { text: 'Dock doors are 10 feet wide and 10 feet high, or more.', by: yard, from: 'yard' },
        {
          text: `${line > 1 ? `${line} trucks have` : 'A truck has'} room to wait in front of the gate, off the public road. ${line > 1 ? 'That is the longest line in the plan.' : 'The plan never has a longer line.'}`,
          by: truck,
        },
        {
          text: `There ${end.pads === 1 ? 'is a flat spot' : `are ${end.pads} flat spots`} where somebody can walk around a whole truck to inspect it before it leaves.`,
          by: truck,
          from: 'land',
        },
      ],
    },
    {
      how: 'With your phone',
      list: [
        {
          text: 'A call holds from the gate to the last stall and along all doors, or there is Wi-Fi. Walk it with the call on.',
          by: drives,
          from: 'yard',
        },
      ],
    },
    {
      how: 'With your eyes',
      list: [
        { text: 'Every lane is paved and close to level.', by: drives, from: 'yard' },
        { text: 'Nothing hangs low over a lane: no bridge, canopy, wire or lamp.', by: drives, from: 'yard' },
        {
          text: 'People on foot have their own path behind a barrier, 6 feet wide, and cross the lanes in few places.',
          by: drives,
          from: 'access',
        },
        {
          text: `${n(end.doors, 'door')} and ${n(end.stalls, 'stall')} have a number that can be read from a truck, and are on one map with every pole.`,
          by: drives,
          from: 'block',
        },
        {
          text: 'Look at ten trailers. The air and power connections are in the same place, and you know how many have swing doors and how many roll up.',
          by: [dropped, yard].filter(Boolean).sort()[0] ?? null,
          from: 'block',
        },
        {
          text: 'The floor behind the doors has no cracks, steps or loose plates on the way the pallets take.',
          by: inside,
          from: 'floor',
        },
      ],
    },
    {
      how: 'At the desk',
      list: [
        {
          text: 'You can say where every trailer is without sending somebody to look.',
          by: [dropped, yard].filter(Boolean).sort()[0] ?? null,
          from: 'block',
        },
        { text: 'No public road runs between the gate and the doors.', by: yard, from: 'yard' },
        {
          text: `There is power to charge ${n(machines, 'machine')}. Ask the electrician what is free, and what more would take.`,
          by: machines ? first(x => x.robots + x.caseRobots + x.carts + x.sortRobots > 0 || x.autoYard) : null,
          from: 'yard',
        },
        { text: 'Somebody answers the phone day and night when a truck is stuck or refused.', by: truck },
        { text: 'Your landlord and your insurer know what is coming.', by: drives ?? inside },
      ],
    },
  ]
    .map(g => ({ ...g, list: g.list.filter(x => x.by) }))
    .filter(g => g.list.length);
}

export function yardPaper(c, { date }) {
  const groups = yardWalk(c),
    all = groups.flatMap(g => g.list),
    soon = Math.min(...all.map(x => x.by)),
    used = [...new Set(all.map(x => x.from).filter(Boolean))],
    box = '<td class="tick"><i></i></td>',
    link = k => `<a href="${safe(FROM[k][1])}">${safe(FROM[k][0])}</a>`;
  let i = 0;
  return paper(
    'Walk your yard',
    `<style>.tick{width:42px;padding-right:0}.tick i{display:inline-block;width:15px;height:15px;border:1.5px solid #14181d;border-radius:3px;vertical-align:-2px}.walk td:first-child{width:22px;color:#5b6570}.walk .by{white-space:nowrap;width:62px}.walk sup{color:#5b6570;line-height:0}.walk h2{margin:0}.walk tr.group td{padding-top:1em;border-bottom-color:#14181d;color:inherit}@media print{body{font-size:11px}.walk th,.walk td{padding-top:.28em;padding-bottom:.28em}.walk table{break-inside:auto}.walk tr{break-inside:avoid}}</style>
<p class="sub">Draft of ${safe(date)}</p>
<h1>Walk your yard before you sign anything</h1>
<p class="lead">${all.length} things no simulation can see. Take a tape measure and your phone, and tick them off. Every No is a job with a name and a date. Start with those for year ${soon}.</p>
<div class="box walk"><table><thead><tr><th></th><th></th><th>Needed</th><th>Yes</th><th>No</th></tr></thead><tbody>${groups
      .map(
        g =>
          `<tr class="group"><td colspan="5"><h2>${safe(g.how)}</h2></td></tr>${g.list
            .map(
              x =>
                `<tr><td>${++i}</td><td>${safe(x.text)}${x.from ? `<sup> ${used.indexOf(x.from) + 1}</sup>` : ''}</td><td class="by">Year ${x.by}</td>${box}${box}</tr>`,
            )
            .join('')}`,
      )
      .join('')}</tbody></table></div>
<p class="note">Walked by, and when: ______________________________</p>
<p class="note">Where it is from: ${used.map((k, j) => `${j + 1} ${link(k)}`).join(', ')}. Lines without a number are our own, and so is the year, which follows the plan. Your supplier and your fleet will have their own limits: ask for them.</p>
<p class="note">Made with Handoff.</p>`,
  );
}

/* ---------- to a supplier ---------- */
const WORK = {
  robot: 'Unload pallets from trailers at the dock',
  caseRobot: 'Unload loose cases from floor-loaded trailers',
  cart: 'Take pallets from the dock into storage without a driver',
  sortRobot: 'Sort pallets by delivery route',
  tractor: 'Move trailers between the yard and the doors without a driver',
  arm: 'Connect the air and power lines of a trailer',
  gate: 'Check trucks in without stopping them at a window',
};
// What the plan buys and when: [{ key, name, years: [{ y, n }], n }]
export function shopping(c) {
  const out = new Map();
  for (const s of c.steps.list)
    for (const x of bought(s.before.cfg, s.after.cfg, c.f.price)) {
      const row = out.get(x.key) ?? out.set(x.key, { key: x.key, name: x.name, n: 0, years: [] }).get(x.key);
      row.n += x.n;
      const same = row.years.find(v => v.y === s.y);
      if (same) same.n += x.n;
      else row.years.push({ y: s.y, n: x.n });
    }
  return [...out.values()];
}

// What the plan counts with for each machine, as words. How little would still do, and what you would pay at most, are in
// your own business case and never in a paper for a supplier.
const mustDo = (cfg, key) => {
  const { rate, unit } = MACHINES[key] ?? {};
  return rate ? `${whole(cfg[rate])} ${unit}` : null;
};

export function supplierRequest(c, { cfg, date }) {
  const goods = shopping(c),
    machines = goods.filter(x => MACHINES[x.key] || x.key === 'arm'),
    built = goods.filter(x => !machines.includes(x)),
    first = c.steps.rows[0],
    last = c.steps.rows.at(-1),
    today = c.asIs[0],
    rated = machines.filter(x => mustDo(cfg, x.key)),
    share = Math.round,
    when = x => x.years.map(v => `${v.n} in year ${v.y + 1}`).join(', ');
  return paper(
    'Request for a price',
    `<p class="sub">Request for a price. Draft of ${safe(date)}</p>
<h1>${safe(machines.length ? `Equipment for a site with ${c.years[0].volume} trucks a day` : 'Building work at the dock')}</h1>
<p class="lead">We are getting a site ready for trucks without a driver. Please send us a price for any part of this list that you can deliver.</p>
<h2>What we need</h2>
${table(
  ['What', 'What it does', 'How many', 'What it must do'],
  machines.map(x => [
    safe(x.name),
    safe(WORK[x.key]),
    safe(when(x)),
    mustDo(cfg, x.key)
      ? `<b>${safe(mustDo(cfg, x.key))}</b> each, over a full week`
      : x.key === 'gate'
        ? `${safe(mins(cfg.gateAuto))} for a truck with a valid booking`
        : 'Day and night, in rain and snow',
  ]),
)}
${built.length ? `<p class="note">Building work, asked for separately: ${safe(built.map(x => `${x.name.toLowerCase()}s: ${when(x)}`).join('. '))}.</p>` : ''}
<h2>The site it works at</h2>
${table(
  ['', 'Year 1', 'Year 5'],
  [
    ['Trucks a day', safe(c.years[0].volume), safe(c.years.at(-1).volume)],
    ['Of which without a driver', `${c.years[0].share}%`, `${c.years.at(-1).share}%`],
    ['Pallets a day', safe(whole(first.k.pallets)), safe(whole(last.k.pallets))],
    [
      'Doors and trailer stalls',
      `${first.cfg.doors} and ${first.cfg.stalls}`,
      `${last.cfg.doors} and ${last.cfg.stalls}`,
    ],
    [
      'People on the floor',
      ...[today, last].map(r => `${hour(r.cfg.shiftStart)} to ${hour(r.cfg.shiftStart + r.cfg.shiftHours)}`),
    ],
  ],
)}
<p class="note">About ${share(cfg.reefer)}% of trailers are refrigerated and ${share(cfg.floor)}% are loaded with loose cases.</p>
<h2>What to put in your offer</h2>
${list([
  'The price of each machine, and the price of installing it.',
  'What service, software and spare parts cost each year, and for how long that price holds.',
  'How fast it works at a site like ours, measured over a full week, and where we can see that.',
  `How often it stops, and how long a person needs to start it again. We count with a stop at ${safe(cfg.fault)}% of trailers and ${safe(cfg.faultMin)} minutes each.`,
  'How many machines one person can look after.',
  'Which safety standards it meets when people walk close by.',
  'The time from order to first use, and what you need from us before that.',
  'What we get back if it does less than the numbers above.',
])}
<h2 class="next">The trial</h2>
<p>We start with one machine of a kind for three months, next to the way we work today. We go on when all of this is true in the last month:</p>
${list([
  ...rated.map(x => `The ${safe(x.name.toLowerCase())} does ${safe(mustDo(cfg, x.key))} or more, stops included.`),
  `It stops at fewer than ${safe(Math.max(2, 2 * cfg.fault))}% of trailers.`,
  'Trucks it works on are not held longer than the others.',
  'Nobody was hurt, and every close call was looked at together.',
])}
<p class="note" style="margin-top:14px">Made with Handoff from ${safe(c.years.length)} simulated years. This is a draft, not an order.</p>`,
  );
}

/* ---------- to a trucking company ---------- */
// How long driverless trucks stay on this site: the middle one, and nine out of ten.
export function stayOf(days, cfg) {
  const all = days
    .flatMap(d => new DockSim(buildDay(d.base, cfg, d.seed), { ...cfg, quick: true }).finish().scored)
    .filter(u => u.driverless && !u.stranger && u.tl.out != null)
    .map(u => u.tl.out - u.tl.arrive)
    .sort((a, b) => a - b);
  return all.length < 5 ? null : { half: all[all.length >> 1], most: all[Math.floor(all.length * 0.9)], n: all.length };
}

export function handoffTerms(c, days, { cfg, date }) {
  // the first year with a driverless truck in the plan's own way of working, and the last one
  const rows = c.steps.rows,
    find = test => rows.findIndex((r, k) => c.years[k].share > 0 && test(r)),
    n = Math.max(0, find(r => r.cfg.avMode === 'drop') < 0 ? find(() => true) : find(r => r.cfg.avMode === 'drop')),
    site = { ...DEFAULTS, ...rows[n].cfg },
    year = c.years[n],
    end = c.years.at(-1),
    stay = stayOf(days(5, year.volume), { ...site, share: year.share, volume: year.volume }),
    drop = site.avMode === 'drop',
    night = site.aroundClock,
    checks = SECURITY[site.security].checks,
    each = v => Math.max(1, Math.round((v.volume * v.share) / 100)),
    until = `${hour(site.shiftStart)} to ${hour(site.shiftStart + site.shiftHours)}`,
    round = m => mins(Math.ceil(m / 5) * 5);
  return paper(
    'Handoff terms',
    `<p class="sub">Terms for the handoff between a trucking company and this site. Draft of ${safe(date)}</p>
<h1>How a truck without a driver hands over its trailer</h1>
<p class="lead">From year ${n + 1}, about ${each(year)} trucks a day come without a driver, and ${each(end)} by year 5. Nobody in the cab means that everything a driver sorts out at the gate has to be agreed before.</p>
${table(
  ['', 'The truck and its company', 'The site'],
  [
    [
      'Before it comes',
      `Books a slot. Says when it will arrive, and says so again when that changes. Two of three trucks come within ${safe(cfg.avSpread)} minutes of that.`,
      `Confirms the slot and names a ${drop ? 'stall' : 'door'} before the truck gets there. ${night ? 'Takes trucks day and night.' : `Takes trucks from ${until}.`}`,
    ],
    [
      'At the gate',
      `Sends a signed message with ${['no', 'one', 'two', 'three', 'four', 'five', 'six'][checks.length]} thing${checks.length === 1 ? '' : 's'} to check: ${safe(checks.map(k => CHECKS[k].name.toLowerCase()).join(', '))}.`,
      `Answers within ${safe(mins(site.autoGate ? site.gateAuto : site.gateManual))}. A truck that passes gets a pass that works once.`,
    ],
    [
      'When a check fails',
      'Waits where the site tells it to. A person at its company answers the phone day and night.',
      `A person looks at it within ${safe(cfg.reviewMin)} minutes, and says yes, no, or what is missing.`,
    ],
    [
      'The trailer',
      `${drop ? 'Backs into the stall it was given, leaves the trailer and picks up another one if there is one.' : 'Backs into the door it was given and waits until it is empty.'}${drop && site.arm ? ' Its own robot arm connects and disconnects the air and power lines.' : ''}`,
      !drop
        ? 'Empties the trailer while the truck waits.'
        : site.arm
          ? `Moves the trailer to a door and back with ${site.autoYard ? 'a yard tractor that drives itself, day and night' : `a yard tractor, from ${until}`}.`
          : `Has a person who connects and disconnects the air and power lines${site.nightHands ? ', day and night' : `, from ${until}`}.`,
    ],
    [
      'In the yard',
      `Drives at ${safe(cfg.avPace)}% of a driver's speed or less, keeps ${safe(cfg.avGap)} feet of extra room, and stops for every person.`,
      'Keeps people out of the lanes, marks where they cross, and tells the truck when a lane is closed.',
    ],
    [
      'When it is stuck',
      `Remote help within ${safe(cfg.assistMin)} minutes. Somebody on the road who can drive it away by hand.`,
      'Knows how to stop it, whom to call, and keeps a place free where it can stand.',
    ],
    [
      'Before it leaves',
      `Does not leave until the inspection is passed.`,
      `Does the inspection before the trip. It takes about ${safe(cfg.launchMin)} minutes.`,
    ],
    [
      'Time on site',
      'Leaves as soon as it may.',
      stay
        ? `Half of the trucks are back on the road within ${safe(round(stay.half))}, and nine of ten within ${safe(round(stay.most))}.`
        : 'To agree.',
    ],
    [
      'When it takes longer',
      'Sends the times of every visit once a month.',
      `Pays $${safe(cfg.detRate)} an hour after ${safe(mins(cfg.free))} on site.`,
    ],
    [
      'Bad weather',
      'Says early when it will not run, and gives a new time when it will.',
      'Keeps the booking, and takes the trucks that waited one after the other.',
    ],
    [
      'What each side knows',
      'Shares where the truck is only on the way to this site, and its health at the gate.',
      'Keeps gate messages for 90 days and gives them to nobody else.',
    ],
  ],
)}
<h2>To fill in together</h2>
${table(
  ['', 'The trucking company', 'The site'],
  [
    ['Who answers, day and night', '&nbsp;', '&nbsp;'],
    ['Who may stop the test', '&nbsp;', '&nbsp;'],
    ['First truck on', '&nbsp;', '&nbsp;'],
    ['Look at the numbers again on', '&nbsp;', '&nbsp;'],
  ],
)}
<p class="note" style="margin-top:14px">Made with Handoff. A draft to talk about, not a contract and not legal advice. ${stay ? `Times on site are from ${safe(stay.n)} simulated visits in year ${n + 1}.` : ''} Speeds, room, response times and the 90 days are planning assumptions. The messages at the gate are described in the project's Fleet Link document.</p>`,
  );
}
