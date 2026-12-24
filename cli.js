// Handoff without the page: the answers for one file, for a scheduled job or another program.
//   node cli.js tonight bookings.csv --site "doors=8&crews=5"
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TARGETS } from './src/advisor.js';
import { account, makeCase, staffedSite } from './src/case.js';
import { DEFAULTS, SETUPS, cleanConfig } from './src/config.js';
import { across, buildDays, guessColumns, readTable, sitesIn, typicalDay, usual, workdays } from './src/data.js';
import { askDay, sheet } from './src/dayplan.js';
import { bills, facts } from './src/facts.js';
import { defaults, unpackFigures } from './src/figures.js';
import { handOver, judge, lanesOf, siteTakes, together } from './src/lanes.js';
import { UNSEEN, canMatch, matchSite } from './src/match.js';
import { resizeDay } from './src/schedule.js';
import { average } from './src/score.js';
import { fitTo } from './src/size.js';
import { clock } from './src/time.js';
import { brief, stepWords, verdict } from './src/ui/brief.js';
import { factsBrief, factsSteps, factsWords } from './src/ui/facts.js';
import { laneWords, priceRequest, reason } from './src/ui/lanes.js';
import { dateOf, daySheet, dayWords, firstDay } from './src/ui/oneday.js';

const SEED = 2026;
export const HELP = `Handoff: is your site ready for driverless trucks?

  node cli.js today    trucks.csv     what the file says: who waits, when, and what it costs
  node cli.js tonight  bookings.csv   who to call so that fewer trucks wait tomorrow
  node cli.js routes   trucks.csv     which loads go driverless first
  node cli.js case     trucks.csv     what to buy, when, and when it pays back

  --site <link or code>   your site, as "Share" in the tool gives it, such as "doors=8&crews=5"
  --like <gate-log.csv>   learn the crews and the gate from a file with the times when trucks really came and left
  --only <name>           one site, when the file has a column with several
  --day <2026-11-17>      the day to plan. Without it: the next day in the file, or the busiest when all have passed
  --print <page.html>     also write the page to print: the day sheet, the one page, the request for prices or the business case
  --json                  numbers for another program, and the site it used, ready for --site

Two made-up files to try it with: node cli.js tonight examples/tomorrow.csv --like examples/gate-log.csv

The file is Excel or CSV with one row per truck, the same as in the tool. Nothing leaves this computer.`;

class Wrong extends Error {} // something the person who typed the command can fix

function options(args) {
  const out = { words: [] },
    named = { '--site': 'site', '--like': 'like', '--only': 'only', '--day': 'day', '--print': 'print' };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--json') out.json = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (Object.hasOwn(named, a)) {
      if (args[i + 1] == null) throw new Wrong(`${a} needs a value.`);
      out[named[a]] = args[++i];
    } else if (a.startsWith('--')) throw new Wrong(`${a} is not an option.`);
    else out.words.push(a);
  }
  return out;
}

// The site from a link or a code, from the times in another file, or from both. Without them: the site that gives the times in this file, or else
// a conventional one of the right size. like: { file, days }
async function siteFrom(text, like, days) {
  let given = null;
  if (text) {
    const found = Object.fromEntries(new URLSearchParams(text.trim().replace(/^.*#/, '')));
    if (!Object.keys(found).some(k => Object.hasOwn(DEFAULTS, k) || k === 'share'))
      throw new Wrong('--site is not a link or a code from "Share" in the tool.');
    given = {
      ...{ name: 'Your site', mine: true, cfg: cleanConfig(found) },
      figures: found.case ? unpackFigures(found.case) : defaults(),
    };
    if (!like) return given;
  }
  const from = workdays((like ?? { days }).days),
    learned = (m, figures) => ({
      ...{
        name: `${m.fit === 'poor' ? 'The closest it came to' : 'A site that fits'} the times in ${like?.file ?? 'your file'}`,
      },
      ...{ mine: true, found: m, cfg: m.site, figures },
    });
  if (like && !canMatch(like.days))
    throw new Wrong('--like needs a file with the times when trucks really came and left, for 30 trucks or more.');
  const plain = cleanConfig({ ...DEFAULTS, ...SETUPS.today.set }),
    sized = given?.cfg ?? { ...plain, ...fitTo(plain, usual(from))?.set },
    found = await matchSite(from, sized);
  if (found) return learned(found, given?.figures ?? defaults());
  const cfg = staffedSite(
    sized,
    across(workdays(days), 3).map(d => ({ base: d.trucks })),
  );
  for (const k of ['crews', 'lifts', 'sorters']) cfg[k] = Math.max(cfg[k], sized[k]); // trucks do not come evenly over the day
  return { name: 'A conventional site, because no --site was given', mine: false, cfg, figures: defaults() };
}

// What --site takes: only what is different from the start.
const codeOf = cfg =>
  String(new URLSearchParams(Object.entries(cfg).filter(([k, v]) => k in DEFAULTS && v !== DEFAULTS[k])));

const siteWords = ({ name, cfg }) =>
  `${name}: ${cfg.doors} doors, ${cfg.crews} crews${cfg.robots ? `, ${cfg.robots} pallet robots` : ''}, open ${cfg.shiftHours === 24 ? 'day and night' : `${clock(cfg.shiftStart * 60)} to ${clock(((cfg.shiftStart + cfg.shiftHours) % 24) * 60)}`}.`;

const at = m => clock(((m % 1440) + 1440) % 1440);
const longDate = d => d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

/* ---------- the four questions: → { data, text, page } ---------- */
// page: () → what --print writes, or null when there is nothing to print
const ASK = {
  today(days, { cfg }, { file, date }) {
    if (!canMatch(days))
      throw new Wrong('This needs the times when trucks really came and left, for 30 trucks or more.');
    const f = facts(workdays(days), { free: cfg.free, rate: cfg.detRate }),
      steps = factsSteps(f, TARGETS.held, { matched: true }),
      words = factsWords(f, TARGETS.held);
    return {
      page: () => factsBrief(f, words, steps, { source: file, date }),
      data: {
        ...{ days: f.days, trucks: f.trucks, heldPercent: f.held, medianMinutes: f.median, hoursPastFree: f.hours },
        ...{ costPerDay: f.cost, costPerDayFromBooking: f.bill?.owed ?? null, busiest: f.when, carriers: f.carriers },
        trucksHeld: bills(workdays(days), { free: cfg.free, rate: cfg.detRate }).map(b => ({ ...b, booked: at(b.booked), came: at(b.came), left: at(b.left) })), // prettier-ignore
      },
      text: [words, ...steps],
    };
  },

  async tonight(days, { cfg }, { day, now, file }) {
    const i = day ? days.findIndex(d => d.date === day) : firstDay(days, now);
    if (i < 0) throw new Wrong(`There is no ${day} in the file. It has ${days[0].date} to ${days.at(-1).date}.`);
    const d = days[i],
      r = await askDay(d.trucks, cfg),
      plan = sheet(d.trucks, cfg, r.after.moves),
      slow = plan.rows.filter(x => !x.drops && x.end != null && x.end - x.start >= cfg.free),
      calls = r.calls.map(c => ({
        ...{ truck: c.t.id, carrier: c.t.carrier ?? '', from: clock(c.from), to: clock(c.to) },
        fleetLink: !!(cfg.link && c.t.driverless),
      })),
      words = dayWords(
        { ...r, sent: calls.filter(c => c.fleetLink).length },
        { target: TARGETS.held, free: cfg.free, slow },
      );
    return {
      page: () =>
        daySheet({
          r,
          byLink: c => !!(cfg.link && c.t.driverless),
          plan,
          cfg,
          date: d.date ? dateOf(d, i, true) : file,
          text: words,
        }),
      data: {
        ...{
          date: d.date,
          trucks: d.trucks.length,
          siteTooSmall: r.full,
          heldWithout: r.now.held,
          heldWith: r.after.held,
          saves: r.saves,
        },
        calls,
        extraCrew: r.extra && { from: clock(r.extra.start * 60), held: r.extra.held, costs: r.extra.costs },
        doors: plan.rows.map(x => ({ truck: x.id, at: clock(x.at), door: x.door })),
      },
      text: [
        { ...words, title: `${d.date ?? 'The day'}: ${words.title}` },
        ...calls.map(c => ({
          title: `${c.fleetLink ? 'Message' : 'Call'} ${c.carrier || 'truck'} about ${c.truck}`,
          text: `Come at ${c.to}, not at ${c.from}.`,
        })),
        ...(r.extra
          ? [
              {
                title: `${calls.length ? 'Or bring' : 'Bring'} in one more crew from ${clock(r.extra.start * 60)} to ${clock(((r.extra.start + 8) % 24) * 60)}`,
                text: `Trucks that stay too long: ${Math.round(r.extra.held)}. With the wages, the day costs $${Math.abs(Math.round(r.extra.costs)).toLocaleString('en-US')} ${r.extra.costs > 0 ? 'more' : 'less'}.`,
              },
            ]
          : []),
      ],
    };
  },

  async routes(days, { cfg }, { date }) {
    const some = across(workdays(days), 3).map((d, i) => ({ base: d.trucks, seed: SEED + i })),
      stay = set => average(some, { ...cfg, ...set }).all.turn,
      site = { av: stay({ share: 100, link: true }), driver: stay({ share: 0 }) },
      lanes = judge(lanesOf(days), { speed: cfg.routeSpeed, usable: cfg.uptime, site }),
      sum = together(lanes),
      steps = await handOver(some, cfg, sum.go);
    return {
      page: () => (sum.go.length ? priceRequest(sum, { cfg, anyHour: siteTakes(steps).step?.anyHour, date }) : null),
      data: lanes.map(l => ({
        ...{ from: l.name, miles: l.miles ?? null, loadsPerWeek: l.perWeek, start: sum.go.includes(l) },
        ...{ hoursSooner: l.sooner ?? null, why: reason(l) },
      })),
      text: [
        laneWords(lanes, sum, steps),
        ...lanes.map(l => ({
          title: `${sum.go.includes(l) ? `${sum.go.indexOf(l) + 1}. ` : 'Not yet: '}${l.name}`,
          text: `${Math.round(l.perWeek)} loads a week${l.miles ? `, ${Math.round(l.miles)} miles` : ''}. ${reason(l)}`,
        })),
      ],
    };
  },

  async case(days, { name, mine, found, cfg, figures }, { file, date }) {
    const day = typicalDay(days),
      from = usual(workdays(days)),
      c = await makeCase(
        v => [{ base: resizeDay(day.trucks, v, SEED), seed: SEED }],
        cfg,
        { ...figures, start: mine ? 'mine' : 'staffed' },
        { from, unknown: found ? UNSEEN : [] },
      ),
      m = account(c.steps.rows, c.asIs, c.f),
      steps = c.steps.list.map(s => stepWords(s, c.f));
    return {
      page: () => brief(c, { site: name, source: `from ${file}`, match: found, cfg, date }),
      data: {
        ...{ trucks: from, invest: m.put, paybackYears: m.back, betterOff: m.net },
        yearsAsIs: c.asIs.map(r => ({ cost: r.run.total, heldPercent: r.k.all.heldPct })),
        steps: steps.map(s => ({ year: s.y + 1, name: s.name, buy: s.buys, cost: s.cost, savesPerYear: s.saves })),
      },
      text: [verdict(c), ...steps.map(s => ({ title: `Year ${s.y + 1}: ${s.name}`, text: `${s.buys}. ${s.effect}.` }))],
    };
  },
};

// A name in a file must not be able to steer the terminal.
// eslint-disable-next-line no-control-regex
const tame = v => String(v).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, ' ');
const wrap = (text, pad) =>
  tame(text)
    .split(' ')
    .reduce(
      (rows, w) => {
        if (rows.at(-1).length + w.length > 90) rows.push('');
        rows[rows.length - 1] += `${rows.at(-1) ? ' ' : ''}${w}`;
        return rows;
      },
      [''],
    )
    .map(r => pad + r)
    .join('\n');

// The days in a file, for one site
async function daysIn(file, only, read) {
  const bytes = await read(file).catch(() => {
    throw new Wrong(`${file} cannot be read.`);
  });
  const table = await readTable(basename(file), bytes).catch(e => {
      throw new Wrong(e.message);
    }),
    map = guessColumns(table.headers, table.rows),
    names = sitesIn(table, map).map(s => s.name);
  if (only != null && !names.includes(only))
    throw new Wrong(names.length ? `--only can be: ${names.join(', ')}.` : 'This file has no column with sites.');
  if (names.length > 1 && only == null)
    throw new Wrong(`This file has ${names.length} sites. Add --only with one of: ${names.join(', ')}.`);
  const found = buildDays(table, map, only ?? null);
  if (!found.days.length) throw new Wrong(found.problems[0] ?? 'No row in this file can be used.');
  return found;
}

// args: what was typed after "node cli.js". → what to print
export async function answer(args, { read = readFile, write = writeFile, now } = {}) {
  const o = options(args),
    [what, file] = o.words;
  if (o.help || !what) return HELP;
  if (!Object.hasOwn(ASK, what)) throw new Wrong(`"${what}" is not one of: ${Object.keys(ASK).join(', ')}.`);
  if (!file) throw new Wrong('Which file? Give an Excel or CSV file with one row per truck.');
  const { days, problems } = await daysIn(file, o.only, read),
    like = o.like && { file: basename(o.like), days: (await daysIn(o.like, null, read)).days },
    site = what === 'today' && !o.site ? { cfg: DEFAULTS } : await siteFrom(o.site, like, days), // the file speaks for itself
    { data, text, page } = await ASK[what](days, site, { ...o, now, file: basename(file), date: longDate(new Date()) }),
    skipped = problems.length;
  let printed = '';
  if (o.print) {
    const html = page();
    if (html)
      await write(o.print, html).catch(() => {
        throw new Wrong(`${o.print} cannot be written.`);
      });
    printed = html ? `The page to print is in ${o.print}.` : 'There is nothing to print.';
  }
  if (o.json) {
    const out = {
      question: what,
      file: basename(file),
      rowsWithProblems: skipped,
      site: codeOf(site.cfg),
      answer: data,
    };
    return JSON.stringify(out, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 2);
  }
  const [head, ...rest] = text;
  return [
    wrap(head.title, ''),
    wrap(head.text.replace('The site in Set up', 'This site'), ''),
    ...(rest.length ? ['', ...rest.flatMap(s => [wrap(s.title, '  '), wrap(s.text, '    ')])] : []),
    '',
    ...(what === 'today' ? [] : [wrap(siteWords(site), '')]),
    ...(printed ? [wrap(printed, '')] : []),
    ...(skipped ? [wrap(`${skipped} ${skipped === 1 ? 'row has' : 'rows have'} a problem. The first: ${problems[0]}`, '')] : []), // prettier-ignore
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    console.log(await answer(process.argv.slice(2)));
  } catch (e) {
    if (!(e instanceof Wrong)) throw e;
    console.error(tame(e.message));
    process.exitCode = 1;
  }
