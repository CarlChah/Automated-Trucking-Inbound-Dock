// Two papers that start the work: what to ask suppliers for, and what to agree with the trucking company. Both are drafts to edit.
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
