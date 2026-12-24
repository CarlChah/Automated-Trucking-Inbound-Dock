// "Which site first?": the business case of every site in the client's file, and what a limited amount of money does best.
import { TARGETS } from '../advisor.js';
import { DEFAULTS, RANGES, SETUPS } from '../config.js';
import { siteCase } from '../sites.js';
import { big, span } from './brief.js';
import { frontier } from './charts.js';
import { button, h, icon, put, saveFile } from './dom.js';
import { STATES, curveOf, firstSteps, fits, sitesBrief, sitesSheet, sitesVerdict, standing } from './ranking.js';

// What belongs to one site. Speeds, prices and wages are the same for all of them.
const OWN = [
  ...new Set([
    ...Object.keys(SETUPS.today.set),
    ...['crews', 'rate', 'lifts', 'sorters', 'gateManual', 'dropShare', 'shiftStart', 'shiftHours'],
    ...['doors', 'stalls', 'vanBays'],
  ]),
];
const pick = (from, keys) => Object.fromEntries(keys.filter(k => k in from).map(k => [k, from[k]]));

export class Sites {
  // page: the business case it is a part of. It has the figures, and the place to draw in.
  constructor({ app, page }) {
    Object.assign(this, { app, page });
    this.reset(null);
  }

  reset(sites) {
    this.sites = sites;
    this.found = new Map(); // name → { id, r }
    this.sims = new Map(); // name → what was simulated for it
    this.rooms = Object.create(null); // a site can have any name
    this.budget = null; // null: all the money it takes
    this.part = Object.create(null);
  }

  stop() {
    this.run = null;
  }

  // a site as it was set up when the file was loaded, with the speeds and prices of now
  basis(data) {
    return { ...this.app.config(), ...pick(data.basis ?? DEFAULTS, OWN) };
  }

  async work() {
    const { app, page } = this,
      data = app.company();
    if (data?.sites !== this.sites) this.reset(data?.sites ?? null);
    if (!this.sites) return;
    const run = (this.run = Symbol('run')),
      cfg = this.basis(data),
      targets = page.targets() ?? TARGETS;
    let last = performance.now();
    for (const site of this.sites) {
      const room = this.rooms[site.name],
        id = JSON.stringify([cfg, room, page.f, targets]);
      if (this.found.get(site.name)?.id === id) continue;
      this.part[site.name] = 0;
      this.progress();
      const at = app.daysOf(site);
      if (!this.sims.has(site.name)) this.sims.set(site.name, new Map());
      const r = await siteCase({ ...site, room }, at.days, at.from, cfg, page.f, {
        targets,
        sims: this.sims.get(site.name),
        onStep: ({ part }) => {
          this.part[site.name] = part;
          this.progress();
          return this.run === run;
        },
        pause: async () => {
          if (performance.now() - last < 28) return;
          await new Promise(done => setTimeout(done));
          last = performance.now();
        },
      });
      if (!r || this.run !== run) return;
      this.found.set(site.name, { id, r, days: site.days });
      this.part[site.name] = 1;
      page.draw();
    }
    this.progress();
  }

  get list() {
    return (this.sites ?? []).map(s => this.found.get(s.name)?.r).filter(Boolean);
  }
  // every site is worked out with the figures of now
  get ready() {
    return !!this.sites && this.list.length === this.sites.length && Object.values(this.part).every(p => p === 1);
  }

  progress() {
    if (this.page.tab !== 'sites' || !this.sites) return;
    const all = this.sites.reduce((a, s) => a + (this.part[s.name] ?? 0), 0) / this.sites.length;
    this.page.line.classList.toggle('on', !this.ready);
    this.page.bar.style.width = `${Math.max(2, all * 100)}%`;
  }

  get money() {
    return this.budget ?? this.list.filter(s => s.pays).reduce((a, s) => a + s.m.put, 0);
  }

  /* ---------- the page ---------- */
  head() {
    const v = this.ready && sitesVerdict(this.list, this.money),
      n = this.sites?.length,
      save = (text, title, ico, run) =>
        button(text, run, { ico, title, disabled: !v, cls: ico === 'download' ? 'primary' : '' });
    return [
      h(
        'div.verdict',
        v
          ? h(`h2.${v.good ? 'good' : 'bad'}`, icon(v.good ? 'check' : 'alert', 26), v.title)
          : h(`h2${n ? '.busy' : ''}`, n ? 'Working out every site…' : 'Which site first?'),
        h(
          'p',
          v
            ? v.text
            : n
              ? `${n} sites, five years each. Every purchase is tried at every site, and stays only if it earns back its price.`
              : 'A company with several sites cannot get all of them ready at once. Load one file with the trucks of every site, and see where the money does the most.',
        ),
      ),
      n
        ? h(
            'div.row',
            save(
              'Site ranking',
              'One page to print or send: the order, the money and what each site needs',
              'download',
              () =>
                saveFile(
                  'handoff-site-ranking.html',
                  sitesBrief(this.list, this.money, {
                    source: this.app.madeUp() ? 'from a made-up company' : 'from uploaded data',
                    date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
                  }),
                  'text/html',
                ),
            ),
            save('Spreadsheet', 'The same as a CSV file', 'both', () =>
              saveFile('handoff-site-ranking.csv', sitesSheet(this.list, this.money), 'text/csv'),
            ),
          )
        : null,
    ];
  }

  draw(main) {
    if (!this.sites) {
      put(
        main,
        h(
          'div.nosites',
          h('div', icon('upload', 30)),
          h(
            'div',
            h('b', 'It takes one more column'),
            h('p', 'The same file as for one site, with a column that says which site each truck came to.'),
            h(
              'div.row',
              button('Your data', () => this.app.openData(), { ico: 'upload', cls: 'primary' }),
              button('Try a made-up company with five sites', () => this.app.openCompany(), { ico: 'play' }),
            ),
          ),
        ),
      );
      return;
    }
    const { list } = this,
      s = standing(list, this.money),
      done = this.ready,
      total = f => list.reduce((a, x) => a + f(x), 0),
      tile = (name, value, text) => h('div.sum', h('span', name), h('b', value), h('small', text)),
      now = s.rows.filter(x => x.state === 'now').length;
    if (!main.contains(this.box)) this.frame(main);
    put(
      this.top,
      tile(
        'Doing nothing costs',
        big(
          total(x => x.now),
          true,
        ),
        `to run ${list.length === 1 ? 'this site' : `${list.length} sites`} for five years`,
      ),
      tile('Sites to do', done ? `${now} of ${list.length}` : '…', 'with this money'),
      tile('Money to buy', done ? big(s.put, true) : '…', 'over five years'),
      tile('Better off by', done ? big(s.net, true) : '…', 'after five years'),
    );
    this.slider(s.all, done);
    this.chart();
    this.rows(s, done);
  }

  frame(main) {
    this.top = h('div.sums');
    this.box = h('div.fill.pay.front', { title: 'Better off after five years, for the money put in' });
    this.range = h('input', {
      type: 'range',
      min: 0,
      step: 'any',
      'aria-label': 'Money to spend',
      oninput: () => {
        const all = +this.range.max;
        this.budget = +this.range.value >= all * 0.995 ? null : +this.range.value;
        this.page.draw();
      },
    });
    this.said = h('output');
    this.table = h('div.sites');
    put(
      main,
      this.top,
      h('div.case-title', h('h3', 'How much money is there?'), h('label.budget', this.said)),
      this.box,
      h('div.budget-line', this.range),
      h('div.case-title', h('h3', 'The sites, in order'), this.app.madeUp() ? h('p.note', 'A made-up company') : null),
      this.table,
    );
  }

  slider(all, done) {
    this.range.max = all || 1;
    this.range.disabled = !done || !all;
    if (document.activeElement !== this.range || this.budget == null) this.range.value = Math.min(all, this.money);
    this.range.style.setProperty('--p', `${all ? (100 * Math.min(all, this.money)) / all : 0}%`);
    this.said.textContent = done ? (this.budget == null ? `${big(all)}, enough for all of them` : big(this.money)) : '';
  }

  chart() {
    const { box } = this;
    if (!box?.isConnected || !box.clientWidth || !this.sites) return;
    const points = curveOf(this.list),
      { put: x, net: y } = standing(this.list, this.money);
    put(
      box,
      points.length
        ? frontier(box, points, { at: this.ready ? { budget: this.money, x, y } : null, format: v => big(v, true) })
        : h('p.wait', this.ready ? 'No site earns back its price yet.' : 'Working out the first site…'),
    );
  }

  rows({ rows }, done) {
    const waiting = this.sites.filter(s => !this.found.has(s.name)),
      top = Math.max(1, ...rows.map(s => Math.abs(s.m.net))),
      room = (s, key, name) =>
        h(
          'label',
          name,
          h('input', {
            type: 'number',
            min: RANGES[key][0],
            max: RANGES[key][1],
            value: s.cfg[key],
            'aria-label': `${name} at ${s.name}`,
            onchange: e => {
              const v = Math.min(RANGES[key][1], Math.max(RANGES[key][0], Math.round(+e.target.value) || s.cfg[key]));
              this.rooms[s.name] = { ...this.rooms[s.name], [key]: v };
              this.page.work();
              this.page.draw();
            },
          }),
        );
    if (this.table.contains(document.activeElement) && document.activeElement.matches('input')) {
      if (!done) return; // somebody is typing
    }
    put(
      this.table,
      ...rows.map((s, i) =>
        h(
          `div.site.${done ? s.state : 'later'}`,
          h('i', String(i + 1)),
          h(
            'div',
            h('b', s.name),
            h('small', `${s.trucks} trucks a day. ${firstSteps(s)}`),
            s.match?.fit === 'poor' ? h('small.warn', `The model ${fits(s)}`) : null,
            s.m.net > 0 && !s.pays ? h('small.warn', 'It pays back, but brings in less than the money costs') : null,
          ),
          h(
            'div.room',
            { title: 'Estimated from the number of trucks. Change them to what the site has' },
            room(s, 'doors', 'Doors'),
            room(s, 'stalls', 'Stalls'),
          ),
          h(
            'div.beam',
            { 'aria-hidden': 'true' },
            h(`i${s.m.net < 0 ? '.minus' : ''}`, {
              style: { left: 0, width: `${s.m.put ? (100 * Math.abs(s.m.net)) / top : 0}%` },
            }),
          ),
          h(
            'span',
            h('b', s.m.put ? big(s.m.net, true) : '–'),
            h('small', !s.m.put ? '' : s.m.net < 0 ? 'short' : 'better off'),
          ),
          h('span', h('b', s.m.put ? big(s.m.put, true) : '$0'), h('small', 'to buy')),
          h(
            'span',
            h('b', s.m.put && s.m.back != null ? span(s.m.back) : '–'),
            h('small', s.m.put && s.m.back == null ? 'not paid back' : s.m.put ? 'to pay back' : ''),
          ),
          h('em', done ? STATES[s.state] : ''),
          button('Open', () => this.app.openSite(s, this.found.get(s.name).days), {
            cls: 'small',
            title: `The whole business case of ${s.name}: options, risks and next steps`,
          }),
        ),
      ),
      ...waiting.map(s => h('div.site.soon', h('i', '…'), h('div', h('b', s.name), h('small', 'Not worked out yet')))),
      h(
        'p.note',
        "In order of what each dollar brings back, in today's money. Doors and stalls are estimated from the number of trucks, so put in your own.",
      ),
    );
  }
}
