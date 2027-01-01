// Answers: each tab takes one question, runs the days it needs and says what it found, with the numbers behind it.
import { CLOSE, LEVERS, TARGETS, changes } from '../advisor.js';
import {
  QUESTIONS,
  STYLES,
  askBad,
  askBest,
  askGrowth,
  askJam,
  askReady,
  askRoute,
  askSend,
  milesFull,
  routeTimes,
  stepsBy,
} from '../answers.js';
import { askFree, hourly, rebooked } from '../free.js';
import { factsPage } from './facts.js';
import { lanesPage } from './lanes.js';
import { dayPage } from './oneday.js';
import { report } from './report.js';
import { average, compareSetups } from '../score.js';
import { SETUPS, cleanConfig, crewsAt, rosterOf } from '../config.js';
import { perDay, setupFor } from '../size.js';
import { clock } from '../time.js';
import { csv } from './csv.js';
import { bookings, crewDay, hover, lines, strip } from './charts.js';
import { button, count, h, icon, minutes, put, money, percent, saveFile, showTab } from './dom.js';

const ROWS = [
  ['Truck time on site', k => k.all.turn, minutes, 'low'],
  ['Trucks held past free time', k => k.all.heldPct, percent, 'low'],
  ['Arrival to empty trailer', k => k.toEmpty, minutes, 'low'],
  ['From truck to van', k => k.vans.handoff, minutes, 'low'],
  ['Vans leaving on time', k => k.vans.onTime, percent, 'high'],
  ['Trucks leaving with a load', k => k.out.pct || null, v => (v == null ? '–' : percent(v)), 'high'],
  ['Doors in use', k => k.doorUse, percent],
  ['Staff hours', k => k.laborHours, count, 'low'],
  ['Cost a day', k => k.cost, money, 'low'],
  ['Cost per pallet', k => k.costPerPallet, v => (v == null ? '–' : `$${v.toFixed(2)}`), 'low'],
];
const rest = () => new Promise(r => setTimeout(r));

// Pages that are not about the future. They work best with the client's own file.
const ALSO = [
  ['facts', 'clock', 'What do my trucks do today?', 'Who waits, at which hours, and what it costs. From your gate log, before anything is simulated.'], // prettier-ignore
  [
    'day',
    'person',
    'Who do I call tonight?',
    'The few bookings to move so that tomorrow runs well, and a day sheet for the doors.',
  ],
  ['lanes', 'route', 'Which loads go driverless first?', 'Your routes in order, how much sooner they arrive, and a sheet to ask carriers for prices.'], // prettier-ignore
];

export class Improve {
  constructor({ app, store }) {
    this.app = app;
    this.store = store;
    this.tab = 'all';
    this.targets = { ...TARGETS };
    this.allowed = new Set(Object.keys(LEVERS));
    const saved = store.get('saved');
    this.saved = (Array.isArray(saved) ? saved : [])
      .filter(x => x?.cfg)
      .slice(-4)
      .map((x, i) => ({ name: String(x.name ?? `Saved ${i + 1}`).slice(0, 30), cfg: cleanConfig(x.cfg) }));
  }

  mount(tabs, about, body) {
    Object.assign(this, { tabs, about, body });
  }

  show(tab = this.tab) {
    this.tab = tab;
    this.run = Symbol('run');
    put(
      this.tabs,
      ...[
        ['all', 'All answers'],
        ['facts', 'Your trucks today'],
        ['day', 'Plan one day'],
        ['lanes', 'Which loads first?'],
        ...Object.entries(QUESTIONS).map(([k, q]) => [k, q.short]),
        ['compare', 'Compare'],
        ['range', 'Day by day'],
      ].map(([k, n]) =>
        h(
          'button',
          { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => this.show(k) },
          n,
        ),
      ),
    );
    showTab(this.tabs);
    put(
      this.about,
      h('span', 'Answers for ', h('b', this.app.name()), `: ${this.app.about()}`),
      h('button.link', { type: 'button', onclick: () => this.app.site() }, 'Change the site'),
    );
    put(this.body);
    this[tab]();
  }

  stop() {
    this.run = null;
  }

  facts() {
    factsPage(this.body, this.app, this.targets.held);
  }

  day() {
    dayPage(this);
  }

  lanes() {
    lanesPage(this);
  }

  /* ---------- questions with one answer ---------- */
  // Works out the answer to one question, and keeps it until the site, the targets or the data change.
  async solve(key, o) {
    const { routeMiles, routeSpeed, uptime, ...site } = this.app.config(),
      id = JSON.stringify([site, this.targets, [...this.allowed], this.app.source()]);
    if (this.id !== id) {
      this.id = id;
      this.known = {};
    }
    const { known, app } = this,
      cfg = app.config(),
      { from, values } = app.volumes(),
      more = { targets: { ...this.targets }, ...o };
    if (key === 'route') {
      const times = (known.route ??= await routeTimes(app.days(4), cfg, more));
      if (!times) {
        known.route = undefined;
        return null;
      }
      return { ...askRoute(times, app.config(), from), times };
    }
    if (known[key]) return known[key];
    const r = await {
      ready: () => askReady(app.days(3), cfg, more),
      free: () => askFree(app.days(6), cfg, more),
      jam: () => askJam((v, n) => app.days(n, v), cfg, { values: values.filter((_, i) => i % 2 === 0), from, ...more }),
      grow: () => askGrowth(v => app.days(3, v), cfg, { values, from, ...more }),
      send: () => askSend(app.days(3), cfg, more),
      bad: () => askBad(app.days(4), cfg, more),
      best: () => askBest(app.days(3), cfg, { ...more, allowed: [...this.allowed] }),
    }[key]();
    if (r) known[key] = r;
    return r;
  }

  steady(run, bar) {
    // keeps the page responsive while days run, and stops when the visitor moves on
    let last = performance.now();
    return {
      onStep: p => {
        bar.style.width = `${Math.min(97, ((p.done + 1) / p.of) * 100)}%`;
        return this.run === run;
      },
      pause: async () => {
        if (performance.now() - last > 24) {
          await rest();
          last = performance.now();
        }
      },
    };
  }

  verdict(key, r) {
    return h(
      'div.verdict',
      h('small', QUESTIONS[key].name),
      h(`h2.${r.good ? 'good' : 'bad'}`, icon(r.good ? 'check' : 'alert', 26), r.title),
      h('p', r.text),
    );
  }

  // Shows a progress bar, then the verdict and `more` under it.
  async answer(key, more, box = this.body) {
    const run = this.run,
      bar = h('i');
    put(
      box,
      h('div.found', h('h2.asked', QUESTIONS[key].name), h('div.progress', bar), h('p.note', QUESTIONS[key].text)),
    );
    await rest();
    const r = await this.solve(key, this.steady(run, bar));
    if (!r || this.run !== run) return;
    put(box, this.verdict(key, r), ...more(r));
  }

  // Every question at once, one after the other.
  async all() {
    const run = this.run,
      keys = Object.keys(QUESTIONS),
      cards = Object.fromEntries(keys.map(k => [k, h('article.reply')])),
      top = h('div.headline'),
      save = button('Download the report', () => this.save(), { cls: 'primary', ico: 'download', disabled: true });
    let good = 0;
    const say = (n, text) => put(top, h('b', n), h('span', text));
    say('…', 'Every question about your site, one after the other. Each one runs many days.');
    put(
      this.body,
      h('div.over', top, save),
      h(
        'div.replies',
        keys.map(k =>
          put(cards[k], h('small', QUESTIONS[k].name), h('div.progress', h('i')), h('p', QUESTIONS[k].text)),
        ),
      ),
      h(
        'section.also',
        h('h3', 'For the trucks you have now'),
        h(
          'div.replies',
          ALSO.map(([tab, ico, name, text]) =>
            h(
              'button.reply',
              { type: 'button', onclick: () => this.show(tab) },
              icon(ico, 22),
              h('b', name),
              h('p', text),
            ),
          ),
        ),
      ),
    );
    await rest();
    for (const k of keys) {
      const r = await this.solve(k, this.steady(run, cards[k].querySelector('.progress i')));
      if (!r || this.run !== run) return;
      good += r.good;
      put(
        cards[k],
        h('small', QUESTIONS[k].name),
        h(`h3.${r.good ? 'good' : 'bad'}`, icon(r.good ? 'check' : 'alert', 20), r.title),
        h('p', r.text),
        button('See the numbers', () => this.show(k), { cls: 'small' }),
      );
    }
    say(
      `${good} of ${keys.length}`,
      good === keys.length
        ? 'questions have a good answer.'
        : 'questions have a good answer. Start with the ones marked in yellow.',
    );
    save.disabled = false;
  }

  save() {
    const app = this.app,
      cfg = app.config(),
      days = app.days(10),
      yours = average(days, cfg),
      plain = average(days, { ...cfg, ...setupFor('today', perDay(days)) }),
      known = { ...this.known, route: this.known.route && askRoute(this.known.route, cfg, app.volumes().from) };
    saveFile(
      'handoff-report.html',
      report({
        name: app.name(),
        trucks: app.volumes().from,
        source: app.source() ? 'from uploaded data' : 'sample data',
        cfg,
        answers: known,
        numbers: ROWS.filter(([, f]) => f(yours) != null).map(([n, f, show]) => [n, show(f(yours)), show(f(plain))]),
        picture: app.picture(),
        date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      }),
      'text/html',
    );
  }

  steps(r, from, unit) {
    // what to add, grouped by when
    const cfg = this.app.config(),
      groups = stepsBy(r.steps),
      best = r.path.at(-1),
      add = best && changes(cfg, best.cfg);
    return h(
      'section.todo',
      h('h3', 'What to change'),
      groups.length
        ? h(
            'ol',
            groups.map(g =>
              h(
                'li',
                h('b', g.v <= from ? 'Now' : unit(g.v)),
                h(
                  'div',
                  g.list.map(s => h('span', s.text)),
                ),
              ),
            ),
          )
        : h('p.note', 'Nothing. It works as it is.'),
      r.stuck
        ? h(
            'p.note',
            `At ${unit(r.stuck.v)}, ${r.stuck.text}, and no single change fixes it. "Lowest cost" can change several things at a time. If that finds nothing either, it takes a second site.`,
          )
        : null,
      best && add.length
        ? h(
            'div.row',
            button(
              'Use these changes',
              () => {
                this.app.apply(Object.fromEntries(add.map(c => [c.key, c.to])), true);
                this.app.say('Your site now has these changes.');
                this.show();
              },
              { cls: 'primary', ico: 'check' },
            ),
            button(
              `Watch ${unit(best.v)}`,
              () => {
                this.app.apply(best.cfg, true);
                this.app.mode('live');
              },
              { ico: 'play' },
            ),
          )
        : null,
    );
  }

  ready() {
    this.answer('ready', r => {
      const xs = r.now.map(x => x.v),
        box = h('div.fill'),
        cost = h('div.fill'),
        after = f =>
          xs.map(v => {
            const p = r.path.find(q => q.v === v);
            return p ? f(p.k) : null;
          }),
        done = r.steps.length > 0;
      rest().then(() => {
        const draw = (el, f, y, more) =>
          el.isConnected &&
          el.append(
            lines(
              el,
              xs,
              [
                { name: 'Your site now', color: 'var(--warn)', values: r.now.map(x => f(x.k)) },
                ...(done ? [{ name: 'With changes', color: 'var(--glow)', values: after(f) }] : []),
              ],
              { xLabel: v => `${v}%`, yLabel: y, ...more },
            ),
          );
        draw(
          box,
          k => k.all.turn,
          v => String(Math.round(v)),
          { target: this.targets.turn, targetName: 'Target' },
        );
        draw(cost, k => k.cost, money);
      });
      return [
        h(
          'div.split-answer',
          h(
            'section',
            h('h3', 'Truck time on site, minutes'),
            box,
            h('h3', 'Cost a day'),
            cost,
            h('p.note', 'Share of driverless trucks, from none to all.'),
          ),
          this.steps(r, r.from, QUESTIONS.ready.at),
        ),
      ];
    });
  }

  free() {
    this.answer('free', r => {
      const { app } = this,
        { now, both } = r,
        cfg = app.config(),
        box = h('div.fill'),
        crews = h('div.crewbox'),
        [was, is] = [now, both].map(x => crewsAt(x.cfg)),
        team = was.some((n, i) => n !== is[i]), // other people at other hours
        { steps } = r,
        some = steps.length > 0,
        moved = both.moved > 0,
        days = app.days(6),
        cols = [
          ['Now', now],
          ...(r.booked.moved ? [['Only other booking times', r.booked]] : []),
          ...(some && r.booked.moved ? [['Only the team', r.people]] : []),
          ...(some ? [[moved ? 'Both' : 'The team that fits', both]] : []),
        ],
        rows = ROWS.filter(([n]) =>
          [
            'Trucks held past free time',
            'Truck time on site',
            'Vans leaving on time',
            'Staff hours',
            'Cost a day',
          ].includes(n),
        ).filter(([, f]) => f(now.k) != null);
      rest().then(() => {
        if (!box.isConnected) return;
        box.append(
          bookings(box, hourly(days, now.cfg), hourly(days, both.cfg), {
            cap: moved ? both.cfg.cap : 0,
            from: both.cfg.shiftStart,
            hours: both.cfg.shiftHours,
          }),
        );
        if (team)
          put(
            crews,
            h('h3', 'Crews at work in each hour'),
            h('div.legend', h('span.k.was', 'Now'), h('span.k.here', 'With the changes')),
            crewDay(crews, was, is),
          );
      });
      return [
        h(
          'div.split-answer',
          h(
            'section',
            h('h3', 'Trucks booked in each hour'),
            moved
              ? h(
                  'div.legend',
                  h('span.k.stay', 'Keeps its time'),
                  h('span.k.away', 'Goes to another hour'),
                  h('span.k.here', 'Comes here instead'),
                )
              : null,
            box,
            h(
              'div.tablebox',
              h(
                'table.compare.small',
                h(
                  'thead',
                  h(
                    'tr',
                    h('th'),
                    cols.map(([n]) => h('th', n)),
                  ),
                ),
                h(
                  'tbody',
                  rows.map(([n, f, show]) =>
                    h(
                      'tr',
                      h('th', n),
                      cols.map(([, x], i) =>
                        h(`td${i === cols.length - 1 && some ? '.mine' : ''}`, h('b', show(f(x.k)))),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          h(
            'section.todo',
            h('h3', 'What to change'),
            some
              ? h(
                  'ol.plain',
                  r.steps.map(s => h('li', h('div', h('b', s.text), s.more ? h('span', s.more) : null))),
                )
              : h('p.note', r.good ? 'Nothing. It works as it is.' : 'Nothing that is free helps.'),
            some
              ? h(
                  'div.row',
                  moved
                    ? button('New booking times', () => this.rebook(now.cfg, both.cfg), {
                        cls: 'primary',
                        ico: 'download',
                        title: 'Every truck to call, with its old and its new time',
                      })
                    : null,
                  button(
                    'Use these changes',
                    () => {
                      app.apply(r.set, true);
                      app.say('Your site now has these changes.', 'good');
                      this.show();
                    },
                    { ico: 'check', cls: moved ? '' : 'primary' },
                  ),
                )
              : null,
            h(
              'p.note',
              `Averages of six days. ${moved ? 'A truck that has to move gets the nearest hour with room while people are there. Ask the carriers before you count on it. ' : ''}${cfg.level ? 'Bookings are spread evenly already. ' : ''}${some && steps.some(s => s.key !== 'cap') ? 'Hiring and shift changes take time too, but no money up front.' : ''}${rosterOf(both.cfg) ? ' A crew works eight hours in a row. Forklift drivers and sorters stay on the whole shift.' : ''}`,
            ),
            crews,
          ),
        ),
      ];
    });
  }

  // The trucks to call, day by day.
  rebook(before, after) {
    const app = this.app,
      rows = app
        .calendar()
        .flatMap(({ date, trucks }, i) =>
          rebooked(trucks, before, after).map(({ t, from, to }) => [
            date ?? `Sample day ${i + 1}`,
            t.id,
            t.carrier ?? '',
            clock(from),
            clock(to),
          ]),
        );
    saveFile(
      'new-booking-times.csv',
      csv([['Date', 'Truck or load ID', 'Carrier', 'Booked', 'New time'], ...rows]),
      'text/csv',
    );
    app.say(`Saved: ${rows.length} trucks to call${app.source() ? '' : ', from sample days'}.`, 'good');
  }

  grow() {
    const { from, values } = this.app.volumes();
    this.answer('grow', r => {
      const xs = values,
        box = h('div.fill'),
        cost = h('div.fill'),
        high = this.targets.turn * 2.5,
        now = f =>
          xs.map(v => {
            const p = r.now.find(q => q.v === v);
            return p && p.k.all.turn < high ? f(p.k) : null;
          }),
        after = f =>
          xs.map(v => {
            const p = r.path.find(q => q.v === v);
            return p ? f(p.k) : null;
          });
      rest().then(() => {
        const draw = (el, f, y, more) =>
          el.isConnected &&
          el.append(
            lines(
              el,
              xs,
              [
                { name: 'Your site now', color: 'var(--warn)', values: now(f) },
                ...(r.steps.length ? [{ name: 'With changes', color: 'var(--glow)', values: after(f) }] : []),
              ],
              { yLabel: y, ...more },
            ),
          );
        draw(
          box,
          k => k.all.turn,
          v => String(Math.round(v)),
          { target: this.targets.turn, targetName: 'Target' },
        );
        draw(
          cost,
          k => k.costPerPallet,
          v => `$${v.toFixed(0)}`,
        );
      });
      return [
        h(
          'div.split-answer',
          h(
            'section',
            h('h3', 'Truck time on site, minutes'),
            box,
            h('h3', 'Cost per pallet'),
            cost,
            h('p.note', 'Trucks a day. The yellow line stops where the site no longer keeps up.'),
          ),
          this.steps(r, from, QUESTIONS.grow.at),
        ),
      ];
    });
  }

  jam() {
    const { from } = this.app.volumes();
    this.answer('jam', r => {
      const few = r.values;
      const box = h('div.fill'),
        high = Math.max(240, r.at.yours.all.turn * 2.5),
        rows = [
          ['Truck time on site', k => k.all.turn, minutes],
          ...(r.at.yours.driver.turn != null && r.at.yours.av.turn != null
            ? [
                ['With a driver', k => k.driver.turn, minutes],
                ['Driverless', k => k.av.turn, minutes],
              ]
            : []),
          ['Waiting for a clear path, all trucks', k => k.care.room, minutes],
          ['Stops for people on foot', k => k.care.stops, count],
          ['Standing still for them, all trucks', k => k.care.stopped, minutes],
          ['Longest line at the gate', k => k.care.queue, v => `${v.toFixed(1)} trucks`],
          ['Vans leaving on time', k => k.vans.onTime, percent],
        ],
        tone = { person: 'var(--driver)', yours: 'var(--glow)', extra: 'var(--violet)' };
      rest().then(
        () =>
          box.isConnected &&
          box.append(
            lines(
              box,
              few,
              Object.entries(STYLES).map(([k, s]) => ({
                name: s.name,
                color: tone[k],
                values: r.curves[k].map(v => (v < high ? v : null)),
              })),
              { yLabel: v => String(Math.round(v)), target: this.targets.turn, targetName: 'Target' },
            ),
          ),
      );
      return [
        r.assumed ? h('p.note', 'Your site has no driverless trucks yet, so this answer uses half of them.') : null,
        h(
          'div.split-answer',
          h(
            'section',
            h('h3', 'Truck time on site by trucks a day, minutes'),
            box,
            h('p.note', 'If the lines stay together, careful driving is not what limits the site.'),
          ),
          h(
            'section',
            h('h3', `An average day with ${from} ${from === 1 ? 'truck' : 'trucks'}`),
            h(
              'div.tablebox',
              h(
                'table.compare.small',
                h(
                  'thead',
                  h(
                    'tr',
                    h('th'),
                    Object.values(STYLES).map(s => h('th', s.name)),
                  ),
                ),
                h(
                  'tbody',
                  rows.map(([name, f, show]) =>
                    h(
                      'tr',
                      h('th', name),
                      Object.keys(STYLES).map(k =>
                        h(`td${k === 'yours' ? '.mine' : ''}`, h('b', f(r.at[k]) == null ? '–' : show(f(r.at[k])))),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            h(
              'div.row',
              button(
                'Change how careful they are',
                () => {
                  this.app.mode('setup');
                  this.app.step('drive');
                },
                { ico: 'tune' },
              ),
              button('See it on the yard', () => this.app.traffic(), { ico: 'heat' }),
            ),
          ),
        ),
      ].filter(Boolean);
    });
  }

  send() {
    this.answer('send', r => {
      const xs = r.now.map(x => x.v),
        box = h('div.fill'),
        miles = h('div.fill'),
        high = this.targets.turn * 2.5,
        low = v => (v != null && v < high ? v : null),
        after = f =>
          xs.map(v => {
            const p = r.path.find(q => q.v === v);
            return p ? f(p.k) : null;
          }),
        plain = f =>
          xs.map(v => {
            const i = r.plain.findIndex(q => q.v >= v),
              b = r.plain[i],
              a = r.plain[i - 1];
            const y = f(b.k),
              x = a && f(a.k);
            return b.v === v ? y : x == null || y == null ? null : (x + y) / 2;
          }),
        now = f =>
          xs.map(v => {
            const p = r.now.find(q => q.v === v);
            return p ? f(p.k) : null;
          });
      rest().then(() => {
        const draw = (el, f, y, more, conventional) =>
          el.isConnected &&
          el.append(
            lines(
              el,
              xs,
              [
                ...(conventional ? [{ name: 'Conventional site', color: 'var(--driver)', values: plain(f) }] : []),
                { name: 'Your site now', color: 'var(--warn)', values: now(f) },
                ...(r.steps.length ? [{ name: 'With changes', color: 'var(--glow)', values: after(f) }] : []),
              ],
              { xLabel: v => `${v}%`, yLabel: y, ...more },
            ),
          );
        draw(
          box,
          k => low(k.all.turn),
          v => String(Math.round(v)),
          { target: this.targets.turn, targetName: 'Target' },
          true,
        );
        draw(
          miles,
          k => low(k.toEmpty),
          v => String(Math.round(v)),
          { target: this.targets.empty, targetName: 'Target' },
          true,
        );
      });
      return [
        h(
          'div.split-answer',
          h(
            'section',
            h('h3', 'Truck time on site, minutes'),
            box,
            h('h3', 'Arrival to empty trailer, minutes'),
            miles,
            h(
              'p.note',
              'Share of emptied trailers that are loaded again, from none to all. A truck that drops its trailer takes a loaded one and goes. A truck that waits at the door also waits for its load.',
            ),
          ),
          this.steps(r, r.from, QUESTIONS.send.at),
        ),
      ];
    });
  }

  async route() {
    const run = this.run,
      loads = this.app.volumes().from,
      head = h('div.verdict'),
      rows = h('div.convoys'),
      a = h('div.fill'),
      b = h('div.fill'),
      dials = h(
        'section',
        h('h3', 'The route'),
        ['routeMiles', 'routeSpeed', 'uptime'].map(k => this.app.dial(k)),
        h(
          'p.note',
          'Trucks bring a load here and drive back, and both ends take as long as this site. Each truck with a driver has one driver, who may drive 11 hours a day within 14 hours of starting work. The weekly limit is left out.',
        ),
      );
    put(this.body, h('h2.asked', QUESTIONS.route.name));
    await rest();
    const first = await this.solve('route', this.steady(run, h('i')));
    if (!first || this.run !== run) return;
    const { times } = first;
    const draw = () => {
      const cfg = this.app.config(),
        r = askRoute(times, cfg, loads);
      put(head, ...this.verdict('route', r).children);
      put(
        rows,
        [
          ['av', 'Driverless, at your site', r.av, 'driverless'],
          ['driver', 'With a driver, at a conventional site', r.driver, 'truck'],
        ].map(([k, name, n, ico]) =>
          h(
            `div.${k}`,
            h('div', h('b', String(n)), h('span', `${name}, ${minutes(times[k])} per visit`)),
            h(
              'p',
              { 'aria-hidden': 'true' },
              Array.from({ length: Math.min(n, 120) }, () => icon(ico, 24)),
            ),
          ),
        ),
      );
      const miles = Array.from({ length: 11 }, (_, i) => 100 + i * 50),
        hours = Array.from({ length: 9 }, (_, i) => i * 30),
        pair = more => [
          { name: 'With a driver', color: 'var(--driver)', values: more('driver') },
          { name: 'Driverless', color: 'var(--glow)', values: more('av') },
        ];
      for (const [el, xs, list, x] of [
        [a, miles, pair(k => miles.map(v => r.need(k, { miles: v }))), v => `${v}`],
        [
          b,
          hours,
          [{ name: 'Driverless', color: 'var(--glow)', values: hours.map(v => r.need('av', { site: v })) }],
          v => (v % 60 ? `${v / 60}` : `${v / 60} h`),
        ],
      ]) {
        put(el);
        el.append(lines(el, xs, list, { xLabel: x, yLabel: v => String(Math.round(v)) }));
      }
    };
    put(
      this.body,
      head,
      rows,
      h(
        'div.split-answer.thirds',
        h('section', h('h3', 'Trucks needed, by miles one way'), a),
        h('section', h('h3', 'Trucks needed, by time at each end'), b),
        dials,
      ),
    );
    await rest();
    draw();
    for (const e of ['input', 'click'])
      dials.addEventListener(e, () => {
        if (this.run === run) draw();
      });
  }

  bad() {
    const cfg = this.app.config();
    this.answer('bad', r => {
      const row = (name, text, k, broke, act) =>
        h(
          'tr',
          h('th', h('b', name), h('small', text)),
          h('td', h('b', minutes(k.all.turn))),
          h('td', h('b', percent(k.all.heldPct))),
          cfg.lastMile ? h('td', h('b', minutes(k.vans.handoff))) : null,
          h('td', h('b', money(k.cost))),
          h(
            `td.${broke ? 'no' : 'yes'}`,
            broke ? `${broke.text[0].toUpperCase()}${broke.text.slice(1)}` : 'Meets every target',
          ),
          h('td', act),
        );
      return [
        h(
          'div.tablebox',
          h(
            'table.compare.small.trouble',
            h(
              'thead',
              h(
                'tr',
                ['', 'Time on site', 'Held', cfg.lastMile ? 'Truck to van' : null, 'Cost', 'Result', '']
                  .filter(x => x != null)
                  .map(x => h('th', x)),
              ),
            ),
            h(
              'tbody',
              row('Normal day', 'Nothing goes wrong', r.normal, null, null),
              r.rows.map(x =>
                row(
                  x.name,
                  x.text,
                  x.k,
                  x.by < CLOSE ? null : x.broke,
                  button('Watch', () => this.app.watch(x), { ico: 'play', cls: 'small' }),
                ),
              ),
            ),
          ),
        ),
        h(
          'p.note',
          'Averages of four days. Watching a bad day changes your set-up. Press Reset in "When it goes wrong" to undo it.',
        ),
      ];
    });
  }

  /* ---------- the best set-up ---------- */
  best() {
    const goal = (key, name, list, show) =>
      h(
        'label.pickone',
        h('span', name),
        h(
          'select',
          {
            onchange: e => {
              this.targets[key] = +e.target.value;
            },
          },
          list.map(v => h('option', { value: String(v), selected: this.targets[key] === v }, show(v))),
        ),
      );
    const chips = h('div.chips'),
      draw = () =>
        put(
          chips,
          ...Object.entries(LEVERS).map(([k, l]) =>
            h(
              'button.chip',
              {
                type: 'button',
                'aria-pressed': String(this.allowed.has(k)),
                onclick: () => {
                  this.allowed.has(k) ? this.allowed.size > 1 && this.allowed.delete(k) : this.allowed.add(k);
                  draw();
                },
              },
              l.name,
            ),
          ),
        );
    draw();
    const out = h('div.found'),
      go = button('Search again', () => this.search(out, go), { cls: 'primary', ico: 'target' });
    put(
      this.body,
      h(
        'div.finder',
        h(
          'div.ask',
          h('h3', 'What must be true'),
          h(
            'div.goals',
            goal('turn', 'Trucks leave within', [45, 60, 90, 120, 150, 180], minutes),
            goal('held', 'Held past free time, at most', [0, 5, 10, 20, 30], v => `${v}% of trucks`),
            goal('empty', 'Trailers are empty within', [60, 90, 120, 180, 240, 360], minutes),
            this.app.config().lastMile
              ? goal('handoff', 'Freight is on a van within', [120, 150, 180, 240, 360, 480, 720, 1080], minutes)
              : null,
            this.app.config().lastMile
              ? goal('vans', 'Vans leaving on time, at least', [50, 70, 80, 90, 95], v => `${v}%`)
              : null,
          ),
          h('h3', 'What may change'),
          chips,
          h('p.note', 'Everything else stays as you set it: trucks, freight, layout, speeds and costs.'),
          go,
        ),
        out,
      ),
    );
    this.search(out, go);
  }

  search(out, go) {
    this.run = Symbol('run');
    go.disabled = true;
    this.answer(
      'best',
      r => {
        go.disabled = false;
        const a = r.now.k,
          b = r.best.k,
          line = (name, f, show) =>
            h('div.versus', h('span', name), h('b', show(f(a))), h('i', '→'), h('b', show(f(b))));
        return [
          h(
            'div.result',
            h(
              'div',
              line('Truck time on site', k => k.all.turn, minutes),
              line('Held past free time', k => k.all.heldPct, percent),
              line('Arrival to empty trailer', k => k.toEmpty, minutes),
              ...(this.app.config().lastMile
                ? [
                    line('From truck to van', k => k.vans.handoff, minutes),
                    line('Vans leaving on time', k => k.vans.onTime, percent),
                  ]
                : []),
              line('Cost a day', k => k.cost, money),
            ),
            r.changes.length
              ? h(
                  'ol',
                  r.changes.map(c => h('li', c.text)),
                )
              : null,
          ),
          r.changes.length
            ? h(
                'div.row',
                button(
                  'Use this set-up',
                  () => {
                    this.app.apply(r.best.cfg, true);
                    this.app.say('Your site now has these changes.');
                    this.show();
                  },
                  { cls: 'primary', ico: 'check' },
                ),
                button(
                  'Watch it run',
                  () => {
                    this.app.apply(r.best.cfg, true);
                    this.app.mode('live');
                  },
                  { ico: 'play' },
                ),
              )
            : null,
        ].filter(Boolean);
      },
      out,
    );
  }

  /* ---------- side by side ---------- */
  compare() {
    const run = this.run,
      box = h('div.wait', 'Running each set-up on ten days…');
    put(this.body, box);
    rest()
      .then(rest)
      .then(() => {
        if (this.run !== run) return;
        const cfg = this.app.config(),
          days = this.app.days(10),
          list = compareSetups(days, cfg);
        for (const [i, x] of this.saved.entries())
          list.push({ key: `s${i}`, name: x.name, saved: i, k: average(days, { ...cfg, ...x.cfg }) });
        const head = h(
          'tr',
          h('th'),
          list.map(x =>
            h(
              `th${x.key === 'yours' ? '.mine' : ''}`,
              x.name,
              x.saved != null
                ? button(
                    '',
                    () => {
                      this.saved.splice(x.saved, 1);
                      this.store.set('saved', this.saved);
                      this.compare();
                    },
                    { ico: 'close', cls: 'ghost small', title: `Remove ${x.name}` },
                  )
                : x.key === 'yours'
                  ? null
                  : button(
                      'Use',
                      () => {
                        this.app.apply(setupFor(x.key, perDay(days)), true);
                        this.show('compare');
                      },
                      { cls: 'small' },
                    ),
            ),
          ),
        );
        const rows = ROWS.filter(([, f]) => list.some(x => f(x.k) != null)).map(([name, f, show, better]) => {
          const v = list.map(x => f(x.k)),
            known = v.filter(x => x != null),
            best = !better || !known.length ? null : better === 'low' ? Math.min(...known) : Math.max(...known),
            top = Math.max(...v.filter(x => x != null), 1e-9);
          return h(
            'tr',
            h('th', name),
            v.map((x, i) =>
              h(
                `td${list[i].key === 'yours' ? '.mine' : ''}${best != null && x != null && Math.abs(x - best) <= Math.abs(best) * 0.001 ? '.best' : ''}`,
                h('b', show(x)),
                h('i', { style: { width: `${((x ?? 0) / top) * 100}%` } }),
              ),
            ),
          );
        });
        put(
          this.body,
          h(
            'div.tablebox',
            h(
              'table.compare',
              h('thead', head),
              h(
                'tbody',
                rows,
                h(
                  'tr',
                  h('th', 'Keeps up'),
                  list.map(x => h(`td${x.key === 'yours' ? '.mine' : ''}`, x.k.finished ? 'Yes' : 'No')),
                ),
              ),
            ),
          ),
          h(
            'div.row',
            button(
              'Save your set-up here',
              () => {
                this.saved = [...this.saved, { name: `Saved ${this.saved.length + 1}`, cfg }].slice(-4);
                this.store.set('saved', this.saved);
                this.compare();
              },
              { ico: 'check' },
            ),
            button(
              'Download as CSV',
              () =>
                saveFile(
                  'handoff-comparison.csv',
                  [
                    ['', ...list.map(x => x.name)],
                    ...ROWS.filter(([, f]) => list.some(x => f(x.k) != null)).map(([n, f]) => [
                      n,
                      ...list.map(x => f(x.k)?.toFixed(2) ?? ''),
                    ]),
                  ]
                    .map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))
                    .join('\r\n'),
                  'text/csv',
                ),
              { ico: 'down' },
            ),
            h(
              'span.note',
              `Average of ten days with the same trucks. Best value in each row is marked.${
                setupFor('today', perDay(days)) === SETUPS.today.set
                  ? ''
                  : ` The ready-made sites have the people and machines for ${Math.round(perDay(days))} trucks a day.`
              }`,
            ),
          ),
        );
      });
  }

  /* ---------- many days ---------- */
  range() {
    const run = this.run,
      t = this.targets;
    put(this.body, h('div.wait', 'Running forty days…'));
    rest()
      .then(rest)
      .then(() => {
        if (this.run !== run) return;
        const days = this.app.days(40),
          k = average(days, this.app.config()),
          pick = f => k.runs.map(f).filter(v => v != null),
          rows = [
            ['Truck time on site', x => x.all.turn, minutes, t.turn],
            ['Trucks held past free time', x => x.all.heldPct, percent, t.held],
            ['Arrival to empty trailer', x => x.toEmpty, minutes, t.empty],
            ['From truck to van', x => (x.vans.planned ? x.vans.handoff : null), minutes, t.handoff],
            ['Vans leaving on time', x => (x.vans.planned ? x.vans.onTime : null), percent, t.vans, 'high'],
            ['Longest wait for one trailer', x => x.toEmptyMax, minutes],
            ['Cost a day', x => x.cost, money],
          ];
        const kept = k.runs.filter(
          x =>
            (x.all.turn ?? 0) <= t.turn &&
            (x.all.heldPct ?? 0) <= t.held &&
            (x.toEmpty ?? 0) <= t.empty &&
            (x.vans.handoff ?? 0) <= t.handoff &&
            (!x.vans.planned || x.vans.onTime >= t.vans) &&
            x.finished,
        ).length;
        put(
          this.body,
          h(
            'div.headline',
            h('b', `${kept} of ${days.length}`),
            h(
              'span',
              'days meet every target. Each dot is one simulated day, and the band holds nine days out of ten.',
            ),
          ),
          h(
            'div.ranges',
            rows
              .filter(r => pick(r[1]).length)
              .map(([name, f, show, target, better]) => {
                const v = pick(f),
                  m = v.reduce((a, b) => a + b, 0) / (v.length || 1);
                return h(
                  'div',
                  h('div', h('b', name), h('span', `${show(m)} on average`)),
                  v.length
                    ? hover(strip(v, { target, format: show, better }), [
                        name,
                        target != null ? `Dashed line: target ${show(target)}` : 'No target',
                      ])
                    : null,
                );
              }),
          ),
        );
      });
  }
}
