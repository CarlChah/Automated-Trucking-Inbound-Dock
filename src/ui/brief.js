// The business case in words, and the version that is printed or sent to somebody: one HTML file that stands on its own.
import { CLOSE, weakest } from '../advisor.js';
import { MACHINES, MOVES, RISKS, account, bought, invest, worthUpTo } from '../case.js';
import { rosterOf } from '../config.js';
import { FIGURES, PRICES } from '../figures.js';
import { SAME } from '../match.js';

const plain = v => Math.round(v).toLocaleString('en-US');
// $2.4 million, $805,000, or short: $2.4M, $805k
export const big = (v, short) => {
  const a = Math.abs(v),
    sign = v < 0 ? '-' : '';
  if (a >= 999500) return `${sign}$${(a / 1e6).toFixed(a < 1e7 ? 1 : 0)}${short ? 'M' : ' million'}`;
  if (short) return a < 500 ? '$0' : `${sign}$${Math.round(a / 1000)}k`;
  return `${sign}$${plain(a < 10000 ? Math.round(a / 100) * 100 : Math.round(a / 1000) * 1000)}`;
};
export const span = y =>
  y < 0.96 ? (m => `${m} month${m === 1 ? '' : 's'}`)(Math.max(1, Math.round(y * 12))) : `${y.toFixed(1)} years`;
const items = (a, b, f) => bought(a.cfg, b.cfg, f.price);
const some = x => `${x.n} ${(x.n === 1 ? x.name : `${x.name}s`).toLowerCase()}`;
export const listOf = list => {
  const arm = list.find(x => x.key === 'arm'),
    rest = list.filter(x => x !== arm || !list.some(t => t.key === 'tractor' && t.n === arm.n));
  return rest
    .map(x =>
      x.key === 'tractor' && !rest.includes(arm) && arm ? `${some(x)} with ${x.n === 1 ? 'an arm' : 'arms'}` : some(x),
    )
    .join(', ');
};

// What each step of the plan is, costs and does.
export function stepWords(s, f) {
  const list = items(s.before, s.after, f),
    cost = invest(list, f),
    saves = s.before.run.total - s.after.run.total,
    held = [s.before.k.all.heldPct ?? 0, s.after.k.all.heldPct ?? 0].map(Math.round);
  return {
    ...MOVES[s.move],
    y: s.y,
    from: s.from,
    list,
    cost,
    saves,
    buys: list.length ? listOf(list) : 'Nothing to buy',
    effect:
      saves > 1000
        ? `Saves ${big(saves, true)} a year`
        : held[1] < held[0]
          ? `Trucks held: ${held[0]}% to ${held[1]}%`
          : 'Keeps the site on target',
    when:
      s.from == null
        ? null
        : s.from === 0
          ? `${saves > 1000 ? 'Pays' : 'Needed'} with or without driverless trucks`
          : `${saves > 1000 ? 'Pays' : 'Needed'} from ${s.from}% driverless`,
    sure: s.from === 0,
  };
}

// The purchase that came closest to paying, when none does.
const nearest = (x, f) => ({
  name: MOVES[x.move].name,
  buys: listOf(items(x.before, x.after, f)),
  cost: invest(items(x.before, x.after, f), f),
  limit: worthUpTo(x, f),
});

const good = r => r.miss < CLOSE;
export const heldIn = r => Math.round(r.k.all.heldPct ?? 0);

// What one truck costs to handle over the five years, with everything that was bought paid in that time. m: from account
export const perTruck = (m, c) => (m.put + m.run) / (c.years.reduce((a, y) => a + y.volume, 0) * c.f.days);
const each = v => `$${plain(v)}`;

const SWAMPED = 75; // % of trucks held: a real site would have done something long ago

// The answer, in a title and a few sentences.
export function verdict(c) {
  const { steps, asIs, years, f } = c,
    m = account(steps.rows, asIs, f),
    n = steps.list.length,
    last = steps.rows.at(-1),
    sure = steps.list.filter(s => s.from === 0).length,
    first = asIs[0].run.total,
    then = asIs.at(-1).run.total,
    idle = `Keeping the site as it is costs ${big(asIs.reduce((a, r) => a + r.run.total, 0))} to run over five years, ${then > first * 1.02 ? `rising from ${big(first, true)} to ${big(then, true)} a year` : 'about the same every year'}${heldIn(asIs.at(-1)) ? `, and ${heldIn(asIs.at(-1))}% of trucks are held past free time by year 5` : ''}.`,
    missed = weakest(last.k, c.targets),
    full = good(last)
      ? ''
      : ` In year 5, with ${years.at(-1).volume} trucks a day, even the plan misses a target: ${missed?.text ?? 'the site is full'}${missed?.key === 'held' ? ` (${heldIn(last)}%)` : ''}.`,
    price =
      f.who === 'terminal' && m.put
        ? ` Handling a truck costs ${each(perTruck(account(asIs, asIs, f), c))} if nothing changes, and ${each(perTruck(m, c))} with the plan.`
        : '',
    lost = m.net - (c.risks?.find(r => r.key === 'wait')?.net ?? m.net), // by starting a year later
    // what the site could have without a machine, when that is a good part of it
    [other, way] = [
      [c.booked, 'better booking times and other hours, without buying anything'],
      [c.people?.rows, 'more people, other hours and doors alone'],
    ]
      .map(([rows, way]) => [rows ? account(rows, asIs, f).net : 0, way])
      .reduce((a, b) => (b[0] > a[0] ? b : a)),
    alone =
      other > 0.25 * m.net
        ? ` ${other < m.net ? `Of that, ${big(other)}` : 'As much'} would also come from ${way}.`
        : '',
    wait =
      lost > 0.03 * m.put
        ? ` Start a year later, and ${lost < m.net ? `${big(lost)} of ${alone ? 'the gain' : 'that'}` : `all of ${alone ? 'the gain' : 'that'}`} is gone.`
        : '';
  if (heldIn(asIs[0]) >= SWAMPED)
    return {
      good: false,
      title: 'Make this site like yours first',
      text: `${heldIn(asIs[0])}% of trucks are held past free time in year 1, before anything changes. No site would live with that, so the doors, crews or hours in Set up are probably not yours. Until they are, every saving here is far too high.`,
      m,
    };
  if (!n || !m.put) {
    const near = !n && c.steps.near,
      close = near && nearest(near, f);
    return {
      good: n > 0,
      title: n ? 'Change how it works. Buy nothing yet' : 'Do not buy anything yet',
      text: `${n ? '' : 'At this size and these prices, no purchase earns back what it costs. '}${close ? `The closest is "${close.name}": it would be worth ${big(close.limit)}, and costs ${big(close.cost)}. ` : ''}${idle}${full}`,
      m,
    };
  }
  if (m.back == null || m.net <= 0)
    return {
      good: false,
      title: `It does not pay back in five years`,
      text: `The plan puts in ${big(m.put)} and is ${big(Math.abs(m.net))} short after five years. ${idle}${full}`,
      m,
    };
  return {
    good: true,
    title: `Put in ${big(m.put)}, get it back in ${span(m.back)}`,
    text: `${idle} The plan leaves ${big(m.net)} more after five years, with every purchase paid.${alone}${wait}${sure ? ` ${sure === n ? 'Every step is' : `${sure} of ${n} steps are`} worth it even if no driverless truck ever comes.` : ''}${price}${full}`,
    m,
  };
}

// How much dearer everything could be before the plan stops paying back in five years, as a factor.
export function headroom(c) {
  const at = x => account(c.steps.rows, c.asIs, c.f, { dearer: x }).net;
  if (at(1) <= 0) return null;
  let lo = 1,
    hi = 10;
  if (at(hi) > 0) return hi;
  for (let i = 0; i < 30; i++) at((lo + hi) / 2) > 0 ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
  return lo;
}

// The busiest weeks in words. In the last year, because that is when the site is fullest.
const busyWords = ({ plan, asIs, more }, f) => {
  const held = r => `${Math.round(r.held)}%`,
    then = !plan.finished
      ? `the plan cannot finish those days${asIs.finished ? '' : ', and neither can the site as it is'}.`
      : asIs.finished
        ? `${held(plan)} of trucks are held then, and ${held(asIs)} if nothing changes.`
        : `${held(plan)} of trucks are held then. If nothing changes, the site cannot finish those days.`,
    hours = more?.finished && Math.round(more.hours),
    help =
      hours > 0 && !plan.finished
        ? ` It needs ${hours} more staff hours a day.`
        : hours > 0 && Math.round(more.held) < Math.round(plan.held)
          ? ` ${hours} more staff hours a day bring the ${held(plan)} down to ${held(more)}.`
          : '';
  return {
    name: `The busiest weeks bring ${f.busy}% more trucks`,
    // for paper, on one line
    short: `${plan.finished ? `${held(plan)} held then` : 'Not done in the day'}, ${asIs.finished ? held(asIs) : 'not done in the day'} if nothing changes`,
    text: `Eight weeks a year, with the people of a usual week. By year ${f.shares.length}, ${then}${help}`,
  };
};

export const riskWords = c => {
  const plan = account(c.steps.rows, c.asIs, c.f);
  return [
    { name: 'As planned', text: 'Nothing goes wrong', ...plan, held: Math.max(...c.steps.rows.map(heldIn)) },
    ...c.risks.map(r => {
      const { better, ...risk } = RISKS[r.key];
      return {
        ...risk,
        ...(better && r.net > plan.net ? { text: better } : {}),
        ...(r.then && busyWords(r.then, c.f)),
        ...r,
      };
    }),
  ];
};

// How wrong the figures of each machine may be before the plan is better off without it.
export function limitWords(c, cfg) {
  return Object.entries(c.limits ?? {}).map(([key, l]) => {
    const { rate, unit } = MACHINES[key],
      own = c.f.price[key],
      room = l && rate ? 1 - l.rate / cfg[rate] : null;
    return {
      key,
      name: PRICES[key].name,
      now: `${rate ? `${plain(cfg[rate])} ${unit}, ` : ''}${big(own)}`,
      slow: !l ? null : !rate ? null : room > 0.01 ? `${plain(l.rate)} ${unit}` : `the full ${plain(cfg[rate])}`,
      dear: !l ? null : l.price > own * 1.02 ? big(l.price) : 'no more than that',
      needed: !!l?.needed,
      alone: !!l, // worth it by itself
      room,
    };
  });
}
// The one with the least room, in a sentence.
export function thinnest(list) {
  const x = list.filter(w => w.room != null).sort((a, b) => a.room - b.room)[0];
  if (!x || x.room > 0.3) return null;
  return `The thinnest margin is the ${x.name.toLowerCase()}: it has to do ${x.slow}. Get that number into the contract.`;
}

// What to do on Monday. act: something the page can open.
export function nextSteps(c, { sample }) {
  const { steps, asIs, f } = c,
    words = steps.list.map(s => ({ ...stepWords(s, f), s })),
    first = words.filter(w => w.y === words[0]?.y && w.list.length),
    top = first.toSorted((a, b) => b.saves - a.saves)[0],
    limit = top && worthUpTo(top.s, f),
    outside = words.filter(w => ['gate', 'yard', 'drop'].includes(w.s.move)),
    yard = words.find(w => w.s.move === 'yard'),
    wait = words.find(w => w.s.from > 0),
    m = account(steps.rows, asIs, f),
    out = [];
  out.push(
    sample
      ? {
          title: 'Put in your own numbers',
          text: 'This case runs on sample days. Load a few weeks of your receiving file, then set your wage, fees and prices under "Every figure".',
          act: 'data',
        }
      : {
          title: 'Set your own prices',
          text: 'Your trucks are loaded. Now set your wage, fees and prices under "Every figure".',
          act: 'figures',
        },
    {
      title: 'Hold it against the books',
      text: `The case says this site costs ${big(asIs[0].run.staff)} a year in staff and ${big(asIs[0].run.trucks)} in ${f.ours ? 'time of your trucks' : 'fees for trucks that are held'}. If finance sees something very different, fix the figures before anything else.`,
    },
  );
  const early = firstThing(c);
  if (early) out.push(early);
  const gain = c.booked && account(c.booked, asIs, f).net;
  if (gain > 0)
    out.push({
      title: 'Start with what is free: other booking times',
      text: `Fewer trucks in the busy hours, and crews that start when the work is there, save ${big(gain)} over five years without buying anything. Handoff lists the trucks to call.${c.risks.find(r => r.key === 'booked')?.net > 0 ? ' The plan still pays after that.' : ' After that, the plan has to be looked at again.'}`,
      act: 'free',
    });
  if (words.length || c.years.some(y => y.share > 0))
    out.push({
      title: 'Walk your yard with a list',
      text: 'Some things no simulation can see: room in front of the doors, the signal behind the last stall, a canopy that hangs low. Handoff makes one page to print and tick off, with the year the plan needs each thing.',
      act: 'walk',
    });
  if (top)
    out.push(
      {
        title: `Ask two suppliers for a price: ${top.buys}`,
        text: `This case counts ${big(top.cost)} with software and training.${limit > top.cost ? ` It is worth buying up to about ${big(limit)}.` : ''} Handoff drafts the request. It leaves out what you would pay at most and how little would still do: keep those to yourself.`,
        act: 'supplier',
      },
      {
        title: 'Try it on one door for three months',
        text: 'Write down staff hours a day, and when each truck comes and leaves, some weeks before and after. Handoff then says if the change helped, or if it was chance. Where the machine stops being worth it is under "What could go wrong".',
        act: 'trial',
      },
    );
  if (f.who === 'terminal')
    out.push({
      title: `Set your price: at least ${each(perTruck(m, c))} for each truck`,
      text: `That pays for staff, fees, service and ${m.put ? 'everything in the plan within five years' : 'nothing new'}. Rent for the land and the building, and your profit, come on top. ${m.put ? `As the site runs today it would be ${each(perTruck(account(asIs, asIs, f), c))}.` : ''}`,
    });
  if (!top && steps.near) {
    const x = nearest(steps.near, f);
    out.push({
      title: `Ask what this would really cost: ${x.buys}`,
      text: `This case counts ${big(x.cost)} with software and training. Below about ${big(x.limit)} it is worth it at this site.`,
    });
  }
  if (!words.length)
    out.push({
      title: 'Look again when something changes',
      text: 'More trucks, higher wages or cheaper robots can turn this around. Try them here first: more trucks each year, or your own prices under "Every figure".',
      act: 'figures',
    });
  if (outside.length)
    out.push({
      title: f.ours
        ? 'Write down the handoff before the first truck comes'
        : 'Agree the handoff with the trucking company',
      text: 'Who connects the air and power lines when nobody is in the cab, how a truck says when it will arrive, and what happens when it fails a check at the gate. Handoff drafts these terms from the plan.',
      act: 'terms',
    });
  if (c.years.some(y => y.share > 0))
    out.push({
      title: 'Choose the routes that go first',
      text: `Long routes with many loads gain the most, because a driver has to stop and rest. Handoff puts yours in order${f.ours ? '.' : ', and drafts a sheet to ask carriers for prices.'}`,
      act: 'lanes',
    });
  if (f.ours)
    out.push({
      title: 'Count the trucks you no longer need',
      text: 'A driverless truck does not have to rest, so it makes more trips a day than one with a driver. This case leaves that saving out, because it has no price for a driverless truck to count with. "Fleet size" shows how many trucks your route needs either way.',
      act: 'fleet',
    });
  if (yard)
    out.push({
      title: yard.y > 1 ? `Start the yard trial in year ${Math.max(1, yard.y - 1)}` : 'Start the yard trial now',
      text: `Trials of self-driving yards take 12 to 18 months, and another 6 to 12 pass between the decision and a working yard. The plan needs it by the start of year ${yard.y + 1}.`,
      from: FIGURES.pace.from,
      url: FIGURES.pace.url,
    });
  if (wait)
    out.push({
      title: `Hold "${wait.name}" until ${wait.s.from}% of your trucks are driverless`,
      text: `Before that it costs more than it brings back. ${f.ours ? 'Look at your own plans' : 'Ask your carriers'} every six months, and run this again with the share you expect.`,
    });
  return out;
}

// "6 from 06:00, 3 from 14:00", "4 all day" or "None"
export function crewText(cfg) {
  const starts = rosterOf(cfg);
  if (!starts) return cfg.crews ? `${cfg.crews} all day` : 'None';
  return [...new Set(starts)]
    .map(h => `${starts.filter(x => x === h).length} from ${String(h).padStart(2, '0')}:00`)
    .join(', ');
}

const good5 = rows => `${rows.filter(good).length} of ${rows.length}`;
// One column for each option, one row for each number.
export function optionTable(c) {
  const list = [
      { key: 'asIs', name: 'Keep it as it is', text: 'Same people, same site', rows: c.asIs },
      ...(c.booked
        ? [{ key: 'booked', name: 'What is free', text: 'Better booking times, crews to match', rows: c.booked }]
        : []),
      { key: 'people', name: 'People and doors', text: 'The usual way to grow, well run', rows: c.people.rows },
      { key: 'steps', name: 'Step by step', text: 'The plan', rows: c.steps.rows },
      { key: 'once', name: 'All at once', text: 'The whole plan in year 1', rows: c.once },
      ...(c.yours ? [{ key: 'yours', name: 'Your set-up', text: 'The site you made, in year 1', rows: c.yours }] : []),
    ].map(o => ({ ...o, m: account(o.rows, c.asIs, c.f) })),
    short = v => big(v, true);
  return {
    list,
    rows: [
      ['Money to buy', o => o.m.put, short, 'low'],
      ['To run it for five years', o => o.m.run, short, 'low'],
      ['Cost of each truck it handles', o => perTruck(o.m, c), each, 'low'],
      ['Better off after five years', o => (o.key === 'asIs' ? null : o.m.net), short, 'high'],
      ["The same in today's money", o => (o.key === 'asIs' ? null : o.m.now), short, 'high'],
      [
        'Pays back in',
        o => (o.m.put ? (o.m.back ?? 99) : null),
        v => (v === 99 ? 'Not in five years' : span(v)),
        'low',
      ],
      ['Most you are behind at any time', o => o.m.most, short, 'low'],
      ['Staff hours a day, year 5', o => o.rows.at(-1).run.hours, plain, 'low'],
      ['Unloading crews, year 5', o => o.rows.at(-1).cfg.crews, (v, o) => crewText(o.rows.at(-1).cfg)],
      ['Trucks held past free time, year 5', o => heldIn(o.rows.at(-1)), v => `${v}%`, 'low'],
      ['Years that meet your targets', o => o.rows.filter(good).length, (v, o) => good5(o.rows), 'high'],
    ],
  };
}

/* ---------- on paper ---------- */
export const safe = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const link = (name, url) =>
  /^https:\/\//.test(url ?? '') ? `<a href="${safe(url)}">${safe(name)}</a>` : safe(name);

export function curve(rows, asIs, f) {
  // money back since today, next to keeping the site as it is: [year, $]. Purchases are paid when a year starts.
  let at = 0;
  const out = [[0, 0]];
  account(rows, asIs, f).years.forEach((y, i) => {
    if (y.buy) out.push([i, (at -= y.buy)]);
    out.push([i + 1, (at += y.saves)]);
  });
  return out;
}

function paperChart(c) {
  const W = 760,
    H = 160,
    L = 52,
    R = 118,
    lines = [
      ['People and doors', '#2b6cb8', curve(c.people.rows, c.asIs, c.f)],
      ['All at once', '#7467c9', curve(c.once, c.asIs, c.f)],
      ['Step by step', '#0c8f5f', curve(c.steps.rows, c.asIs, c.f)],
    ],
    all = lines.flatMap(l => l[2].map(p => p[1])),
    lo = Math.min(0, ...all),
    hi = Math.max(1, ...all),
    x = v => L + (v / 5) * (W - L - R),
    y = v => 14 + ((hi - v) / (hi - lo)) * (H - 46);
  const ends = lines.map(([n, col, p]) => ({ n, col, y: y(p.at(-1)[1]) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => (e.at = Math.max(e.y, i ? ends[i - 1].at + 15 : 0)));
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Money back over five years, next to keeping the site as it is">${[
    lo,
    0,
    hi,
  ]
    .filter((v, i) => i === 1 || Math.abs(y(v) - y(0)) > 16)
    .map(
      v =>
        `<path d="M${L} ${y(v)}H${W - R}" stroke="${v ? '#dfe3e7' : '#14181d'}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v ? big(v, true) : '$0'}</text>`,
    )
    .join('')}${lines
    .map(
      ([, col, p], i) =>
        `<path d="M${p.map(q => `${x(q[0]).toFixed(1)} ${y(q[1]).toFixed(1)}`).join('L')}" fill="none" stroke="${col}" stroke-width="${i === 2 ? 3 : 1.7}"/>`,
    )
    .join('')}${ends
    .map(
      e =>
        `<circle cx="${W - R}" cy="${e.y}" r="3.500" fill="${e.col}"/><text x="${W - R + 9}" y="${e.at + 4}">${e.n}</text>`,
    )
    .join(
      '',
    )}${[1, 2, 3, 4, 5].map(i => `<text x="${x(i - 0.5)}" y="${H - 6}" text-anchor="middle">Year ${i}</text>`).join('')}</svg>`;
}

const lasts = m =>
  m < 100
    ? `${Math.round(m)} min`
    : `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`;
// How well the model fits the times in the file. m: what matchSite found
export function matchWords(m) {
  const where = m.apart
    ? `Checked on ${m.n} trucks from ${m.days === 1 ? 'a day' : `${m.days} days`} that were not used to set it up`
    : `Compared with the same ${m.n} trucks it was set up with. A file with more days would be a harder test`;
  return {
    title: {
      good: 'The model behaves like your site',
      rough: 'The model comes close to your site',
      poor: 'The model does not behave like your site yet',
    }[m.fit],
    good: m.fit !== 'poor',
    short: `${m.fit === 'poor' ? 'Does not fit' : m.fit === 'rough' ? 'Close to' : 'Fits'} your file: trucks spend ${lasts(m.real.mean)} on site there and ${lasts(m.model.mean)} in the model.`,
    times: `${lasts(m.real.mean)} on site in the file, ${lasts(m.model.mean)} in the model`,
    text: `${where}. On site: ${lasts(m.real.mean)} in your file, ${lasts(m.model.mean)} in the model. Held past free time: ${Math.round(m.real.held)}% and ${Math.round(m.model.held)}%.${
      m.order < SAME && m.fit !== 'poor'
        ? ` It does not see which trucks take long${m.modes ? '' : '. A "Live or drop" column would help'}.`
        : ''
    }`,
  };
}

const PEOPLE = {
  crews: ['unloading crew', 'unloading crews'],
  lifts: ['forklift driver', 'forklift drivers'],
  sorters: ['sorter', 'sorters'],
  yardTractors: ['yard tractor', 'yard tractors'],
  yardHands: ['person in the yard', 'people in the yard'],
};
// What the site can do before anything is bought, or null when it has the people it needs.
export function firstThing({ free }) {
  if (!free) return null;
  const { before, after, found } = free,
    more = [],
    less = [];
  for (const [k, names] of Object.entries(PEOPLE)) {
    const d = after.cfg[k] - before.cfg[k];
    if (d) (d > 0 ? more : less).push(`${Math.abs(d)} ${names[Math.abs(d) === 1 ? 0 : 1]}`);
  }
  const and = list => list.join(' and '),
    held = [heldIn(before), heldIn(after)],
    cost = after.run.total - before.run.total;
  if (!more.length && !less.length) return null;
  return {
    title: more.length
      ? `Add ${and(more)} first`
      : `${found ? 'See if' : 'Do the same work with'} ${and(less)} less${found ? ' can do the same work' : ''}`,
    text: `${more.length && less.length ? `With ${and(less)} less, this` : 'This'} ${Math.abs(cost) < 5000 ? 'costs nothing' : `${cost > 0 ? 'costs' : 'saves'} ${big(Math.abs(cost))} a year`}${held[1] < held[0] - 1 ? ` and takes trucks held past free time from ${held[0]}% to ${held[1]}%` : ''}. The plan starts from there, so robots do not get the credit for it.${found ? ' These numbers were found from the times of your trucks, so check them at the site.' : ''}`,
  };
}

// One page to print or send, that stands on its own.
export const paper = (title, body) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title>
<style>
body{margin:0;background:#fff;color:#14181d;font:14px/1.42 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{max-width:820px;margin:0 auto;padding:38px 28px 50px}h1{font-size:2.15em;line-height:1.1;margin:0 0 8px;letter-spacing:-.01em}h2{font-size:1.25em;margin:1.35em 0 .45em}p{margin:0}.sub{color:#5b6570;margin:0 0 6px}.lead{font-size:1.08em;margin:0 0 12px}
svg{width:100%;height:auto;display:block}svg text{font:12px system-ui,sans-serif;fill:#3c4650}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.35em .8em .35em 0;border-bottom:1px solid #dfe3e7;font-weight:400;vertical-align:top}td{font-variant-numeric:tabular-nums}thead th{font-weight:600}.plan{background:#eef8f3;padding-left:.6em}td.plan{font-weight:600}.plan+th,.plan+td{padding-left:.6em}
ol{margin:0;padding-left:20px}li{margin:0 0 .45em}small,.note{color:#5b6570;font-size:.87em}.note{margin-top:.6em}.years{display:grid;grid-template-columns:repeat(5,1fr);gap:12px}.years>div{border-top:2px solid #14181d;padding-top:6px;break-inside:avoid}.years b,.years small{display:block;line-height:1.3}.years p{margin-top:7px;border-left:3px solid #0c8f5f;padding-left:7px}.years .later{border-color:#e0a100}.years .none{border:0;padding:0}a{color:#1f5fae}
@media (max-width:640px){.years{grid-template-columns:1fr}.box{overflow-x:auto}}@media print{@page{margin:12mm}body{font-size:11.500px}main{padding:0;max-width:none}.box{overflow:visible}h2{break-after:avoid}table,ol{break-inside:avoid}.next{break-before:page}.last{break-before:page}}
</style></head><body><main>
${body}
</main></body></html>`;

// Why the plan does not buy everything in year 1.
export function pacing(c) {
  const [once, steps] = [c.once, c.steps.rows].map(rows => account(rows, c.asIs, c.f));
  return once.put && once.net > steps.net * 1.05
    ? `Buying everything in year 1 brings back ${big(once.net - steps.net)} more, if all of it works from the first day. It also puts ${big(once.most, true)} out before anything is proven, against ${big(steps.most, true)}. Step by step, you can stop after any year.`
    : 'Step by step, you can stop after any year.';
}

// c: what makeCase found. site: a name. source: where the trucks come from.
export function brief(c, { site, source, sample, match, cfg, date }) {
  const v = verdict(c),
    { list, rows } = optionTable(c),
    f = c.f,
    words = c.steps.list.map(s => stepWords(s, f)),
    risks = riskWords(c),
    limits = limitWords(c, cfg),
    cell = (o, [, get, show]) => (get(o) == null ? '–' : show(get(o), o)),
    price = Object.entries(PRICES).filter(
      ([k]) =>
        words.some(w => w.list.some(x => x.key === k)) ||
        items(c.asIs[0], c.people.rows.at(-1), f).some(x => x.key === k),
    );
  return paper(
    `Business case${c.mine ? `: ${site}` : ''}`,
    `<style>@media print{body{font-size:13px}th,td{padding-block:.27em}}.short :is(thead th,td){white-space:nowrap}</style>
<p class="sub">Business case: getting this site ready for driverless trucks. ${c.mine ? safe(site) : 'It starts as a conventional site'}. ${safe(date)}</p>
<h1>${safe(v.title)}</h1>
<p class="lead">${safe(v.text)}</p>
${match ? `<p class="note">${safe(`${matchWords(match).title}. ${matchWords(match).text}`)}</p>` : ''}
<h2>Money back, next to keeping the site as it is</h2>
${paperChart(c)}
<h2>What to do in each year</h2>
<div class="years">${c.years
      .map(
        (y, i) =>
          `<div><b>Year ${i + 1}</b><small>${y.share}% driverless, ${y.volume} trucks a day</small>${
            words
              .filter(w => w.y === i)
              .map(
                w =>
                  `<p${w.from ? ' class="later"' : ''}><b>${safe(w.name)}</b><small>${safe(w.buys)}${w.cost ? `, ${big(w.cost, true)}` : ''}. ${safe(w.effect)}.${w.from ? ` ${safe(w.when)}.` : ''}</small></p>`,
              )
              .join('') || '<p class="none"><small>Nothing new</small></p>'
          }</div>`,
      )
      .join('')}</div>
<p class="note">Green steps pay, or are needed, with or without driverless trucks. Yellow ones wait for them.</p>
<h2 class="next">The options</h2>
<div class="box"><table><thead><tr><th></th>${list.map(o => `<th${o.key === 'steps' ? ' class="plan"' : ''}>${safe(o.name)}</th>`).join('')}</tr></thead><tbody>${rows
      .map(
        r =>
          `<tr><th>${safe(r[0])}</th>${list.map(o => `<td${o.key === 'steps' ? ' class="plan"' : ''}>${safe(cell(o, r))}</td>`).join('')}</tr>`,
      )
      .join('')}</tbody></table></div>${c.steps.list.length ? `<p class="note">${safe(pacing(c))}</p>` : ''}
<h2>What could go wrong with the plan</h2>
<div class="box"><table class="short"><thead><tr><th></th><th>Better off by</th><th>Pays back in</th></tr></thead><tbody>${risks.map(r => `<tr><th>${safe(r.name)}${r.then ? `. <small>${safe(r.short)}</small>` : ''}</th><td>${big(r.net, true)}</td><td>${r.back == null ? 'Not in five years' : span(r.back)}</td></tr>`).join('')}</tbody></table></div>
${
  limits.length
    ? `<h2 class="next">How wrong can the figures be?</h2>
<div class="box"><table><thead><tr><th></th><th>Counted with</th><th>Still worth it when it does</th><th>Or when one costs</th></tr></thead><tbody>${limits.map(w => `<tr><th>${safe(w.name)}</th><td>${safe(w.now)}</td><td>${safe(w.slow ? `${w.slow} or more` : '–')}</td><td>${safe(w.dear ? (w.needed ? 'needed for the targets' : `up to ${w.dear}`.replace('up to no', 'no')) : '–')}</td></tr>`).join('')}</tbody></table></div>`
    : ''
}
<h2${limits.length ? '' : ' class="next"'}>Next steps</h2>
<ol>${nextSteps(c, { sample })
      .map(s => `<li><b>${safe(s.title)}.</b> ${safe(s.text)}${s.url ? ` Source: ${link(s.from, s.url)}.` : ''}</li>`)
      .join('')}</ol>
<h2 class="last">What this is based on</h2>
<p>${safe(c.years[0].volume)} trucks a day in year 1, ${safe(source)}. Each year is simulated with its own number of trucks and share of driverless ones. ${c.mine ? 'Today is the site as it was set up, with no more people than it needs.' : 'Today is a conventional site with the same trucks, freight and doors, and just enough people to meet the targets.'} Staff cost ${safe(`$${f.wage.toFixed(2)}`)} an hour with benefits. ${f.ours ? `A truck on site costs $${safe(f.truckHour)} an hour.` : `A truck costs $${safe(cfg.detRate)} an hour after ${safe(cfg.free)} minutes on site.`}</p>
<div class="box"><table><thead><tr><th>Figure</th><th>Used here</th><th>Where it is from</th></tr></thead><tbody>${[
      ...price.map(([k, p]) => [p.name, `$${plain(f.price[k])}`, p, f.price[k] === p.value]),
      ...Object.entries(FIGURES)
        .filter(([k]) => f.ours || !['truckHour', 'driverPart'].includes(k))
        .map(([k, p]) => [
          p.name,
          p.unit === '$' ? `$${f[k]}` : `${f[k]}${p.unit === '%' ? '%' : ` ${p.unit}`}`,
          p,
          f[k] === p.value,
        ]),
    ]
      .map(
        ([name, value, p, same]) =>
          `<tr><td>${safe(name)}</td><td>${safe(value)}</td><td><small>${same ? `${p.kind === 'source' ? '' : 'Planning assumption. '}${safe(p.text ?? '')}${p.url ? ` (${link(p.from, p.url)})` : ''}` : 'Your own figure'}</small></td></tr>`,
      )
      .join('')}</tbody></table></div>
<p class="note" style="margin-top:14px">Made with Handoff. The days, the trucks and the link to them are simulated. Prices are planning figures, not quotes. What equipment is still worth after five years is left out, and so are taxes and subsidies.</p>`,
  );
}

// Every option and every year, for a spreadsheet.
export function sheet(c) {
  const { list } = optionTable(c),
    head = [
      'Option',
      'Year',
      'Driverless trucks %',
      'Trucks a day',
      'Money to buy $',
      'Staff $',
      c.f.ours ? 'Truck time $' : 'Fees for held trucks $',
      'Service and software $',
      'Running cost $',
      'Better than keeping it $',
      'Total since today $',
      'Staff hours a day',
      'Trucks held past free time %',
      'Unloading crews',
    ];
  return [
    head,
    ...list.flatMap(o => {
      let at = 0;
      return o.rows.map((r, i) => {
        const y = o.m.years[i];
        at += y.saves - y.buy;
        return [
          o.name,
          i + 1,
          c.years[i].share,
          c.years[i].volume,
          ...[
            y.buy,
            r.run.staff,
            r.run.trucks,
            r.run.upkeep,
            r.run.total,
            y.saves,
            at,
            r.run.hours,
            r.k.all.heldPct ?? 0,
          ].map(Math.round),
          crewText(r.cfg).replaceAll(',', ' and'),
        ];
      });
    }),
  ]
    .map(row => row.join(','))
    .join('\n');
}
