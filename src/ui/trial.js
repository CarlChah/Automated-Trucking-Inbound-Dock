// "Did it work?": the days since a change at the site next to the days before it, what it is worth, and what to do now.
// Before there is a trial: what to expect from the first purchases of the plan, and how long it takes to see it.
import { workdays } from '../data.js';
import { MIN_DAYS, TRIAL, compareTrial, daily, planTrial, trialDays, worth } from '../trial.js';
import { big, paper, safe, span, stepWords } from './brief.js';
import { trial } from './charts.js';
import { button, h, icon, minutes, put, saveFile } from './dom.js';

const whole = v => String(Math.round(v));
const points = v => (Math.abs(v) < 0.95 ? Math.abs(v).toFixed(1).replace('.0', '') : whole(Math.abs(v)));
const back = years => (years > 20 ? 'more than 20 years' : span(years));
const day = date =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const LOOK = {
  held: { name: 'Trucks held', of: 'of trucks held past free time', show: v => `${whole(v)}%` },
  turn: { name: 'Time on site', of: 'on site, for the average truck', show: minutes },
};

// "between 2 and 20", or "between 5 fewer and 8 more" when it could go either way
const range = (key, [a, b]) =>
  key === 'held'
    ? a < 0 && b > 0
      ? `between ${points(a)} fewer and ${points(b)} more of every 100 trucks`
      : `between ${between(a, b)} of every 100 trucks`
    : a < 0 && b > 0
      ? `between ${points(a)} minutes less and ${points(b)} more`
      : `between ${between(a, b)} minutes`;
const between = (a, b) =>
  [a, b]
    .map(points)
    .sort((x, y) => x - y)
    .join(' and ');

// The answer in a title and a few sentences. r: from compareTrial, w: from worth
export function trialVerdict(r, w) {
  const { key, before, since, by, low, high } = r,
    n = points(by),
    [was, is] = [before, since].map(x => LOOK[key].show(x[key])),
    raw = since[key] - before[key],
    other = raw - by, // what more or fewer trucks did
    fewer = since.trucks < before.trucks,
    trucks =
      Math.abs(other) > Math.max(1, 0.15 * Math.abs(raw))
        ? ` There were also ${fewer ? 'fewer' : 'more'} trucks, ${whole(since.trucks)} a day instead of ${whole(before.trucks)}. What that did is taken out.`
        : '',
    sure = `With 95% certainty it is ${range(key, [low, high])}.`;
  const money =
    w.year > 0
      ? ` It is worth about ${big(w.year)} a year${w.back == null ? '' : `, and pays for itself in ${back(w.back)}`}.`
      : w.year < -5000
        ? ' So far it costs more than it brings back.'
        : '';
  if (r.state === 'better')
    return {
      good: w.year >= 0 && !(w.back > 10),
      title:
        w.year < 0 || w.back > 10
          ? 'It worked, but it does not pay yet'
          : w.back != null && w.back <= 5
            ? 'It worked. Go on with the next step'
            : 'It worked',
      text: `${key === 'held' ? `The change keeps ${n} of every 100 trucks from being held past free time` : `The change saves ${n} minutes for each truck`}. ${sure}${trucks}${money}`,
    };
  if (r.state === 'worse')
    return {
      good: false,
      title: 'It got worse. Stop and find out why',
      text: `${key === 'held' ? `Since the change, ${n} more of every 100 trucks are held past free time` : `The change adds ${n} minutes for each truck`}. ${sure}${trucks}`,
    };
  const went = `${key === 'held' ? 'Trucks held' : 'Truck time on site'} went from ${was} to ${is}`,
    saved = w.people > 0;
  if (r.state === 'same')
    return {
      good: saved && w.year > 0,
      title: saved ? 'It saves people, and trucks are no slower' : 'Nothing changed that matters',
      text: `${went}. ${sure}${trucks}${saved ? money : ' If it saves staff hours, enter them: truck times stay about the same.'}`,
    };
  return {
    good: false,
    title: 'Too early to say',
    text: `${went}, but it could still be chance. What the change did is ${range(key, [low, high])}.${trucks} ${
      r.state === 'faint'
        ? 'If there is a difference, it is too small to see within half a year.'
        : `About ${r.more} more ${r.more === 1 ? 'day' : 'days'} like these would tell.`
    }${saved && w.year > 0 ? ` The staff hours alone are worth about ${big(w.year)} a year.` : ''}`,
  };
}

export class Trial {
  // page: the business case it is a part of
  constructor({ app, page }) {
    Object.assign(this, { app, page });
    this.reset(null);
  }

  reset(days) {
    this.days = days;
    this.from = null;
    this.key = null;
    this.took = { staff: [], cost: 0 };
  }

  // the days with real times, or an empty list
  get list() {
    const days = this.app.dated();
    if (days !== this.days) {
      this.reset(days);
      if (days && this.app.madeUp()) this.took = { staff: [...TRIAL.staff], cost: TRIAL.cost };
    }
    return days ? daily(workdays(days), this.app.config().free) : [];
  }

  get enough() {
    return this.list.length >= 2 * MIN_DAYS;
  }

  // what is compared, with everything the visitor chose
  get found() {
    const { list } = this;
    if (list.length < 2 * MIN_DAYS) return null;
    this.from ??=
      this.app.madeUp() && list.some(d => d.date === TRIAL.from) ? TRIAL.from : list[Math.floor(list.length / 2)].date;
    const held = compareTrial(list, this.from, 'held');
    this.key ??= held.before.held >= 8 ? 'held' : 'turn';
    const r = this.key === 'held' ? held : compareTrial(list, this.from, 'turn');
    return { list, r, w: worth(r, this.took, this.app.config(), this.page.f) };
  }

  change(set) {
    Object.assign(this, set);
    this.page.drawSide();
    this.page.draw();
  }

  /* ---------- the page ---------- */
  head() {
    const f = this.found,
      v = f && trialVerdict(f.r, f.w);
    return [
      h(
        'div.verdict',
        v ? h(`h2.${v.good ? 'good' : 'bad'}`, icon(v.good ? 'check' : 'alert', 26), v.title) : h('h2', 'Did it work?'),
        h(
          'p',
          v
            ? v.text
            : 'After a trial everybody has an opinion. Load your file with the days before and since the change, and see if it helped, or if it was chance or just fewer trucks.',
        ),
      ),
      v
        ? h(
            'div.row',
            button('Result', () => this.save(), {
              ico: 'download',
              cls: 'primary',
              title: 'One page to print or send: what changed, how sure it is, and what it is worth',
            }),
          )
        : null,
    ];
  }

  side(box) {
    const f = this.found,
      number = (name, value, on, more) =>
        h(
          'label.took',
          h('span', name),
          h('input', {
            type: 'number',
            min: 0,
            step: 'any',
            value: value > 0 ? value : '',
            placeholder: '–',
            onchange: e => {
              on(Math.min(1e9, Math.max(0, +e.target.value || 0)));
              this.page.draw();
            },
            ...more,
          }),
        ),
      staff = i => v => {
        this.took.staff[i] = v;
      };
    put(
      box,
      h('h3', 'When did it start?'),
      h(
        'select.when',
        { 'aria-label': 'First day of the change', onchange: e => this.change({ from: e.target.value }) },
        f.list
          .slice(MIN_DAYS, f.list.length - MIN_DAYS + 1)
          .map(d => h('option', { value: d.date, selected: d.date === this.from }, day(d.date))),
      ),
      h('p.note', 'The first day with the change. Do not try out dates until the result looks good.'),
      h('h3', 'What should get better?'),
      h(
        'div.seg',
        { role: 'group' },
        Object.entries(LOOK).map(([k, x]) =>
          h(
            'button',
            { type: 'button', 'aria-pressed': String(k === this.key), onclick: () => this.change({ key: k }) },
            x.name,
          ),
        ),
      ),
      h('h3', 'What did it take?'),
      number('Money to buy, $', this.took.cost, v => (this.took.cost = v)),
      number('Staff hours a day before', this.took.staff[0], staff(0)),
      number('Staff hours a day since', this.took.staff[1], staff(1)),
      h('p.note', 'Your file does not say these. Without them, only the time of the trucks is counted.'),
    );
  }

  draw(main) {
    const f = this.found;
    if (!f) {
      this.before(main);
      return;
    }
    const { r, w, list } = f,
      look = LOOK[this.key ?? 'held'],
      tile = (name, value, text) => h('div.sum', h('span', name), h('b', value), h('small', text));
    this.box = h('div.fill.pay.trial', { title: `${look.name} on each day, before and since the change` });
    put(
      main,
      h(
        'div.sums',
        tile('Before', look.show(r.before[r.key]), look.of),
        tile('Since', look.show(r.since[r.key]), look.of),
        tile(
          'From the change',
          `${r.by < 0 ? '−' : '+'}${points(r.by)}${r.key === 'held' ? ' points' : ' min'}`,
          `between ${[r.low, r.high].map(v => `${v < 0 ? '−' : '+'}${points(v)}`).join(' and ')}`,
        ),
        tile(
          w.back == null ? 'Worth in a year' : 'Pays back in',
          w.back == null ? big(w.year, true) : back(w.back),
          w.back == null
            ? w.people == null
              ? 'without staff hours'
              : w.time
                ? 'staff and trucks'
                : 'staff only'
            : `${w.time ? 'at' : 'staff hours alone,'} ${big(w.year, true)} a year`,
        ),
      ),
      h(
        'div.case-title',
        h('h3', `${look.name}${this.app.company()?.site ? ` at ${this.app.company().site}` : ''}, day by day`),
        h('p.note', h('i.dashed'), 'without the change, as far as the days before can say'),
      ),
      this.box,
      this.table(r, w),
      h(
        'p.note',
        `${this.app.madeUp() ? 'A made-up trial. ' : ''}The number of trucks is taken out of the comparison. Anything else that changed at the same time is not: a new carrier, a holiday, a new shift. Leave out the first days while people learn.`,
      ),
    );
    this.values = list.map(d => ({
      date: d.date,
      value: d[this.key ?? 'held'],
      note: `${d.trucks} trucks`,
    }));
    this.chart();
  }

  table(r, w) {
    const { staff } = this.took,
      rows = [
        ['Days counted', r.before.days, r.since.days, whole],
        ['Trucks a day', r.before.trucks, r.since.trucks, whole],
        ['Truck time on site', r.before.turn, r.since.turn, minutes],
        ['Trucks held past free time', r.before.held, r.since.held, LOOK.held.show],
        ...(w.people == null ? [] : [['Staff hours a day', staff[0], staff[1], whole]]),
      ];
    return h(
      'div.tablebox',
      h(
        'table.compare.small',
        h('thead', h('tr', h('th'), h('th', 'Before'), h('th.mine', 'Since'))),
        h(
          'tbody',
          rows.map(([name, a, b, show]) =>
            h('tr', h('th', name), h('td', h('b', show(a))), h('td.mine', h('b', show(b)))),
          ),
        ),
      ),
    );
  }

  chart() {
    const { box } = this,
      f = this.found;
    if (!box?.isConnected || !box.clientWidth || !f) return;
    const { r } = f,
      key = this.key ?? 'held';
    put(
      box,
      trial(box, this.values, {
        from: this.from,
        r: { before: r.before[key], since: r.since[key], by: r.by, low: r.low, high: r.high },
        format: v => (key === 'held' ? `${Math.round(v)}%` : `${Math.round(v)}m`),
        name: LOOK[key].of,
        day,
        pick: date => {
          // there have to be enough days on both sides
          const at = this.values.findIndex(d => d.date === date);
          this.change({ from: this.values[Math.min(this.values.length - MIN_DAYS, Math.max(MIN_DAYS, at))].date });
        },
      }),
    );
  }

  /* ---------- before there is a trial ---------- */
  before(main) {
    const some = this.app.dated() ? this.list.length : null,
      c = this.page.ready,
      steps = c?.steps.list.filter(s => s.y === c.steps.list[0].y) ?? [];
    put(
      main,
      h(
        'div.nosites',
        h('div', icon('target', 30)),
        h(
          'div',
          h('b', some == null ? 'It takes your file, from before and since' : 'It takes more days with times'),
          h(
            'p',
            some == null
              ? `One row for each truck, with the date, the actual arrival and the departure. At least ${MIN_DAYS} days before the change and ${MIN_DAYS} since.`
              : `Your file has ${some === 1 ? '1 day' : `${some} days`} with a date, arrivals and departures. It takes at least ${MIN_DAYS} before the change and ${MIN_DAYS} since.`,
          ),
          h(
            'div.row',
            button('Your data', () => this.app.openData(), { ico: 'upload', cls: 'primary' }),
            button('Try a made-up trial', () => this.app.openTrial(), { ico: 'play' }),
          ),
        ),
      ),
      h('div.case-title', h('h3', 'How long does the trial have to run?')),
      c && !steps.length ? h('p.note', 'The plan buys nothing, so there is nothing to try out.') : null,
      steps.length || !c
        ? (this.plan = h('div.tablebox', h('p.wait', 'Working out the first steps of the plan…')))
        : null,
    );
    if (steps.length) this.expect(c, steps);
  }

  // The first purchases of the plan, each tried on its own days.
  async expect(c, steps) {
    const box = this.plan,
      y = c.years[steps[0].y],
      free = c.cfg.free,
      set = { share: y.share, volume: y.volume },
      id = JSON.stringify([steps.map(s => [s.before.cfg, s.after.cfg]), set, free, this.app.source()]);
    if (this.known?.id !== id) {
      let last = performance.now();
      const run = (this.run = Symbol('run')),
        rows = await planTrial(
          steps.map(s => ({ before: { ...s.before.cfg, ...set }, after: { ...s.after.cfg, ...set } })),
          trialDays(this.app.calendar(), 40),
          free,
          {
            pause: async () => {
              if (performance.now() - last < 28) return;
              await new Promise(done => setTimeout(done));
              last = performance.now();
            },
          },
        );
      if (this.run !== run) return;
      this.known = { id, rows };
    }
    if (!box.isConnected) return;
    const weeks = n => {
        const w = Math.max(1, Math.ceil(n / Math.max(5, c.f.days / 52)));
        return w > 26 ? 'More than half a year' : `${w} ${w === 1 ? 'week' : 'weeks'} before, ${w} since`;
      },
      cell = (x, show) => h('td', h('b', `${show(x.before)} → ${show(x.after)}`));
    put(
      box,
      h(
        'table.compare.small',
        h(
          'thead',
          h(
            'tr',
            ['', 'Trucks held', 'Truck time on site', 'Staff hours a day', 'To be sure, count'].map(x => h('th', x)),
          ),
        ),
        h(
          'tbody',
          steps.map((s, i) => {
            const x = this.known.rows[i],
              seen = [x.held.by < -2.5 && x.held.need, x.turn.by < -4 && x.turn.need].filter(Boolean),
              words = stepWords(s, c.f);
            return h(
              'tr',
              h('th', words.name, h('small', words.buys)),
              cell(x.held, v => `${whole(v)}%`),
              cell(x.turn, minutes),
              cell(x.hours, whole),
              h(
                'td',
                h(
                  'b',
                  seen.length
                    ? weeks(Math.min(...seen))
                    : x.hours.after < 0.95 * x.hours.before
                      ? 'Staff hours. Truck times stay about the same'
                      : 'Too small to see on its own',
                ),
              ),
            );
          }),
        ),
      ),
      h(
        'p.note',
        'What the plan expects from its first steps, one after the other, each with as many people as suit it. The time is what it takes to tell the difference from chance in eight of ten trials. It is counted twice, because real days differ more than modelled ones. If only half of the gain comes true, it takes four times as long.',
      ),
    );
  }

  save() {
    const { r, w } = this.found,
      app = this.app;
    saveFile(
      'handoff-trial.html',
      trialBrief(r, w, this.took, {
        madeUp: app.madeUp(),
        free: app.config().free,
        ours: this.page.f.ours,
        date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      }),
      'text/html',
    );
    app.say('Saved. Open it in a browser and print it, or send it on.', 'good');
  }
}

// One page to print or send.
export function trialBrief(r, w, took, { madeUp, free, ours, date }) {
  const v = trialVerdict(r, w),
    rows = [
      ['Days counted', r.before.days, r.since.days, whole],
      ['Trucks a day', r.before.trucks, r.since.trucks, whole],
      ['Truck time on site', r.before.turn, r.since.turn, minutes],
      [`Trucks held past ${free} minutes`, r.before.held, r.since.held, LOOK.held.show],
      ...(w.people == null ? [] : [['Staff hours a day', took.staff[0], took.staff[1], whole]]),
    ],
    money = x => `${x < 0 ? '-' : ''}$${Math.abs(Math.round(x)).toLocaleString('en-US')}`;
  return paper(
    'Did it work?',
    `<p class="sub">Result of a trial that started on ${safe(day(r.from))}. ${madeUp ? 'A made-up trial. ' : ''}${safe(date)}</p>
<h1>${safe(v.title)}</h1>
<p class="lead">${safe(v.text)}</p>
<h2>Before and since</h2>
<div class="box"><table><thead><tr><th></th><th>Before</th><th>Since</th></tr></thead><tbody>${rows.map(([n, a, b, show]) => `<tr><th>${safe(n)}</th><td>${safe(show(a))}</td><td>${safe(show(b))}</td></tr>`).join('')}</tbody></table></div>
<h2>What it is worth</h2>
<div class="box"><table><tbody>
<tr><th>${ours ? 'Time of your trucks' : 'Fees for trucks that are held'}, saved a day</th><td>${money(w.time)}</td></tr>
<tr><th>Staff, saved a day</th><td>${w.people == null ? 'not entered' : money(w.people)}</td></tr>
<tr><th>In a year, after service</th><td>${money(w.year)}</td></tr>
<tr><th>Money to buy</th><td>${took.cost > 0 ? money(took.cost) : 'not entered'}</td></tr>
<tr><th>Pays back in</th><td>${w.back == null ? '–' : back(w.back)}</td></tr>
</tbody></table></div>
<h2>How it is counted</h2>
<p>Each day is one measurement. The comparison is a straight line through all days, with the number of trucks and the change as its two causes, so more or fewer trucks do not count as a success. The range holds the real difference in 95 of 100 such trials. Anything else that changed at the same time is in the result too.</p>
<p class="note" style="margin-top:14px">Made with Handoff.</p>`,
  );
}
