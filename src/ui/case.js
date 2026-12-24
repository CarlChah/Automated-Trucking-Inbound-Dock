// "Make the case": what to buy, when, and what it pays back. It works the plan out year by year and shows each part as soon as it is known.
import { cleanConfig } from '../config.js';
import { account, automated, makeCase } from '../case.js';
import { busiest } from '../data.js';
import { UNSEEN } from '../match.js';
import { FIGURES, PRICES, RAMPS, WHO, cleanFigures, defaults } from '../figures.js';
import {
  big,
  brief,
  curve,
  firstThing,
  headroom,
  heldIn,
  limitWords,
  matchWords,
  nextSteps,
  optionTable,
  pacing,
  perTruck,
  riskWords,
  sheet,
  span,
  stepWords,
  thinnest,
  verdict,
} from './brief.js';
import { hover, payback } from './charts.js';
import { button, h, icon, put, saveFile, showTab } from './dom.js';
import { handoffTerms, supplierRequest, yardPaper } from './papers.js';
import { Sites } from './sites.js';
import { Trial } from './trial.js';

const TABS = [
  ['plan', 'The plan'],
  ['options', 'The options'],
  ['risks', 'What could go wrong'],
  ['next', 'Next steps'],
  ['sites', 'Which site first?'],
  ['trial', 'Did it work?'],
  ['figures', 'Every figure'],
];
const LINES = {
  people: ['People and doors', 'var(--driver)'],
  once: ['All at once', 'var(--violet)'],
  steps: ['Step by step', 'var(--glow)'],
};
const rest = () => new Promise(r => setTimeout(r));

export class Case {
  constructor({ app, store, targets }) {
    Object.assign(this, { app, store, targets });
    this.tab = 'plan';
    this.f = cleanFigures(store.get('case'));
    this.sims = new Map();
    this.now = {};
    this.several = new Sites({ app, page: this });
    this.trial = new Trial({ app, page: this });
  }

  mount(tabs, body) {
    this.tabs = tabs;
    this.body = body;
    this.head = h('div.case-head');
    this.main = h('div.case-main');
    this.side = h('aside.case-side');
    this.bar = h('i');
    this.line = h('div.progress.case-bar', this.bar);
    put(body, this.line, this.head, h('div.case-grid', this.side, this.main));
    new ResizeObserver(() => ({ sites: this.several, trial: this.trial })[this.tab]?.chart() ?? this.chart()).observe(
      this.main,
    );
  }

  show(tab = this.tab) {
    // back from watching one year of the plan: the site is your own again
    const { away } = this;
    this.away = null;
    if (away && JSON.stringify(this.app.config()) === away.seen) this.app.apply(away.own, true);
    if (tab !== this.tab) this.body.scrollTop = 0;
    this.tab = tab;
    put(
      this.tabs,
      ...TABS.map(([k, n]) =>
        h(
          'button',
          { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => this.show(k) },
          n,
        ),
      ),
    );
    showTab(this.tabs);
    this.drawSide();
    this.work();
    this.draw();
  }

  stop() {
    this.run = null;
    this.several.stop();
  }

  // Called when a setting of the site changed from inside this page.
  touch() {
    this.set({});
  }

  // Figures from a link somebody sent.
  load(figures) {
    this.f = figures;
  }

  set(change, again = true) {
    Object.assign(this.f, change);
    this.f = cleanFigures(this.f);
    this.store.set('case', this.f);
    if (!again) return;
    clearTimeout(this.soon);
    this.soon = setTimeout(() => this.work(), 260);
  }

  /* ---------- working it out ---------- */
  async work() {
    if (this.tab === 'sites') {
      this.run = null; // one thing at a time
      return this.several.work();
    }
    this.several.stop();
    if (this.tab === 'trial' && this.trial.enough) {
      this.run = null;
      this.line.classList.remove('on');
      return;
    }
    const app = this.app,
      cfg = app.config(),
      source = app.source(),
      id = JSON.stringify([cfg, this.f, this.targets(), source]);
    if (this.id === id && (this.run || this.now.risks)) return;
    // a site out of several was simulated for the ranking already
    if (this.source !== source) this.sims = this.several.sims.get(app.company()?.site) ?? new Map();
    this.source = source;
    this.id = id;
    const run = (this.run = Symbol('run')),
      from = app.volumes().from,
      old = this.now;
    this.now = { cfg };
    this.line.classList.add('on');
    this.bar.style.width = '2%';
    if (old.risks) this.stale = old;
    this.draw();
    await rest();
    let last = performance.now();
    // a big site takes longer, so it is sampled on fewer days. So is one of several, for the same numbers as in the ranking
    const found = await makeCase((v, like) => app.days(like > 55 || app.company() ? 1 : 2, v), cfg, this.f, {
      from,
      targets: this.targets(),
      unknown: app.matched() ? UNSEEN : [],
      sims: this.sims,
      onStep: ({ part }) => {
        this.bar.style.width = `${Math.max(2, part * 100)}%`;
        return this.run === run;
      },
      onPart: (name, value) => {
        if (this.run !== run) return;
        if (name === 'asIs') Object.assign(this.now, value, { asIs: value.rows, f: this.f });
        else if (name === 'once') this.now.once = value.rows;
        else if (name !== 'risks') this.now[name] = value;
        if (this.tab === 'plan') this.draw();
      },
      pause: async () => {
        if (performance.now() - last > 28) {
          await rest();
          last = performance.now();
        }
      },
    });
    if (!found || this.run !== run) return;
    this.now = { ...found, cfg };
    this.stale = null;
    this.line.classList.remove('on');
    this.draw();
  }

  get ready() {
    return this.now.risks ? this.now : null;
  }

  /* ---------- the page ---------- */
  draw() {
    this.main.dataset.tab = this.tab;
    if (this.tab === 'sites') {
      this.main.classList.remove('old');
      put(this.head, ...this.several.head());
      this.several.draw(this.main);
      return;
    }
    if (this.tab === 'trial') {
      this.main.classList.remove('old');
      put(this.head, ...this.trial.head());
      this.trial.draw(this.main);
      return;
    }
    this.drawHead();
    this.main.classList.toggle('old', !this.ready && !!this.stale && this.tab !== 'figures');
    const c = this.ready ?? this.stale;
    this.drawToday(this.now);
    if (this.tab === 'figures') {
      if (this.main.querySelector('.figures') && this.main.contains(document.activeElement)) return; // somebody is typing
      this.figures();
    } else if (this.tab === 'plan') this.plan(this.now.steps || !this.stale ? this.now : this.stale);
    else if (!c) put(this.main, h('p.wait', 'Working out the plan first…'));
    else this[this.tab](c);
  }

  drawHead() {
    const c = this.ready,
      save = (text, title, ico, run) =>
        button(text, run, { ico, title, disabled: !c, cls: ico === 'download' ? 'primary' : '' });
    const v = c && verdict(c);
    put(
      this.head,
      h(
        'div.verdict',
        v
          ? h(`h2.${v.good ? 'good' : 'bad'}`, icon(v.good ? 'check' : 'alert', 26), v.title)
          : h('h2.busy', 'Working out what to buy, and when…'),
        h(
          'p',
          v
            ? v.text
            : 'Five years are simulated one after the other, each with its own trucks. Every purchase is tried, and stays only if it earns back its price.',
        ),
      ),
      h(
        'div.row',
        save(
          'Business case',
          'One file to print or send: the plan, the options, the risks and where every figure is from',
          'download',
          () => this.save(),
        ),
        save('Spreadsheet', 'Every option and every year as a CSV file', 'both', () =>
          saveFile('handoff-business-case.csv', sheet(this.ready), 'text/csv'),
        ),
      ),
    );
  }

  save() {
    const app = this.app,
      own = app.source() && !app.madeUp();
    saveFile(
      'handoff-business-case.html',
      brief(this.ready, {
        site: `${app.name()}${app.story() ? ', a made-up business' : ''}`,
        source: own ? 'from uploaded data' : app.source() ? 'from a made-up week' : 'sample data',
        sample: !own,
        match: this.ready.mine ? app.matched() : null,
        cfg: this.ready.cfg,
        date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      }),
      'text/html',
    );
    app.say('Saved. Open it in a browser and print it, or send it on.', 'good');
  }

  // What the visitor decides: who is asking, how fast it goes, and where the site starts.
  drawSide() {
    if (this.tab === 'trial' && this.trial.enough) return this.trial.side(this.side);
    const f = this.f,
      several = this.tab === 'sites', // each site has its own start
      cfg = this.app.config(),
      pick = (list, value, on) =>
        h(
          'div.seg',
          { role: 'group' },
          list.map(([k, name, title]) =>
            h('button', { type: 'button', title, 'aria-pressed': String(value === k), onclick: () => on(k) }, name),
          ),
        ),
      ramp = Object.keys(RAMPS).find(k => RAMPS[k].shares.every((v, i) => v === f.shares[i])),
      redo = set => {
        this.set(set);
        this.drawSide();
      };
    const bars = f.shares.map((v, i) => {
      const out = h('output', `${v}%`),
        slide = h('input', {
          type: 'range',
          min: 0,
          max: 100,
          step: 5,
          value: v,
          'aria-label': `Driverless trucks in year ${i + 1}, percent`,
          oninput: () => {
            out.textContent = `${slide.value}%`;
            slide.style.setProperty('--p', `${slide.value}%`);
            this.set({ shares: this.f.shares.map((x, k) => (k === i ? +slide.value : x)) });
            for (const b of this.side.querySelectorAll('.ramps button')) b.setAttribute('aria-pressed', 'false');
          },
          style: { '--p': `${v}%` },
        });
      return h('label', out, slide, h('span', `Year ${i + 1}`));
    });
    put(
      this.side,
      h('h3', 'Who are you?'),
      pick(
        Object.entries(WHO).map(([k, w]) => [k, w.name]),
        f.who,
        who => redo({ who }),
      ),
      h('p.note', WHO[f.who].text(cfg.free)),
      h('h3', 'How fast do driverless trucks come?'),
      h(
        'div.ramps',
        pick(
          Object.entries(RAMPS).map(([k, r]) => [k, r.name]),
          ramp,
          k => redo({ shares: [...RAMPS[k].shares] }),
        ),
      ),
      h('div.shares', bars),
      several ? null : h('h3', 'What is there today?'),
      several
        ? null
        : pick(
            [
              [
                'staffed',
                'Conventional site',
                'People at the gate, in the yard and on the floor, with your trucks, freight and doors',
              ],
              ['mine', 'My set-up', 'The site you made in the first step'],
            ],
            f.start === 'auto' ? (automated(cfg) ? 'staffed' : 'mine') : f.start,
            start => redo({ start }),
          ),
      (this.today = h('div.today')),
      h('div.knobs', this.knob('growth'), this.knob('pace')),
    );
  }

  // Two things to know about the site it starts from: how well it fits the file, and what to do before buying anything.
  drawToday(c) {
    const match = c.mine && this.app.matched(),
      first = c.asIs && firstThing(c);
    put(
      this.today,
      match ? h('p.note', matchWords(match).short) : null,
      first ? h('p.note', h('b', `${first.title}. `), 'The plan starts from there. See the next steps.') : null,
    );
  }

  knob(key) {
    const x = FIGURES[key],
      [min, max, step] = x.range,
      out = h('output'),
      paint = () => {
        out.textContent = `${this.f[key]}${x.unit === '%' ? '%' : ''}`;
      },
      nudge = d =>
        h(
          'button.nudge',
          {
            type: 'button',
            'aria-label': `${x.name}: ${d > 0 ? 'more' : 'less'}`,
            onclick: () => {
              this.set({ [key]: Math.min(max, Math.max(min, this.f[key] + d * step)) });
              paint();
            },
          },
          d > 0 ? '+' : '−',
        );
    paint();
    return h('div.knob', h('span', x.name), h('div.val', nudge(-1), out, nudge(1)));
  }

  /* ---------- the plan ---------- */
  plan(c) {
    const done = c.risks ? c : null,
      m = done && account(c.steps.rows, c.asIs, c.f),
      room = done && headroom(c),
      price = this.f.who === 'terminal', // what a truck costs, and what to ask for it
      tile = (name, value, text) => h('div.sum', h('span', name), h('b', value ?? '…'), h('small', text)),
      none = c.asIs && c.asIs.reduce((a, r) => a + r.run.total, 0);
    this.box = h('div.fill.pay', { title: 'Money back over five years' });
    this.shown = c;
    const years = c.years ?? Array.from({ length: 5 }, (_, i) => ({ i, share: this.f.shares[i] })),
      ready = c.steps?.rows.length ?? 0;
    put(
      this.main,
      h(
        'div.sums',
        price
          ? tile(
              'A truck costs today',
              none && `$${Math.round(perTruck(account(c.asIs, c.asIs, c.f), c))}`,
              'to handle, if nothing changes',
            )
          : tile('Doing nothing costs', none && big(none, true), 'to run the site for five years'),
        tile(
          'Money to buy',
          m && big(m.put, true),
          m ? `at most ${big(m.most, true)} behind at any time` : 'design, software and training included',
        ),
        tile(
          'Better off by',
          m && big(m.net, true),
          `after five years, ${m ? big(m.now, true) : '…'} in today's money`,
        ),
        price
          ? tile(
              'Charge at least',
              m && `$${Math.round(perTruck(m, c))}`,
              'a truck, and the plan is paid in five years',
            )
          : tile(
              'Prices could rise',
              done && (room == null ? '–' : room >= 10 ? 'a lot' : `${Math.round((room - 1) * 100)}%`),
              room != null || !done
                ? 'before it stops paying back in five years'
                : m.put
                  ? 'it does not pay back as it is'
                  : 'there is nothing to buy',
            ),
      ),
      h(
        'div.case-title',
        h('h3', 'Money back, next to keeping the site as it is'),
        h('p.note', h('i.sure'), 'pays with or without driverless trucks', h('i.later'), 'waits for them'),
      ),
      this.box,
      h(
        'div.years',
        years.map((y, i) => {
          const steps = c.steps?.list.filter(s => s.y === i) ?? [],
            row = c.steps?.rows[i];
          return h(
            `section${i < ready ? '' : '.soon'}`,
            h(
              'header',
              h('b', `Year ${i + 1}`),
              row
                ? button('', () => this.watch(i), {
                    cls: 'small ghost',
                    ico: 'play',
                    title: `Watch year ${i + 1} of the plan in 3D`,
                  })
                : null,
              h('span', `${y.share}% driverless${y.volume ? `, ${y.volume} a day` : ''}`),
            ),
            steps.map(s => this.stepCard(s, c.f)),
            i < ready && !steps.length ? h('p.note', 'Nothing new') : null,
            row && row.miss >= 0.1 ? h('p.warn', `Still over target: ${heldIn(row)}% of trucks are held`) : null,
          );
        }),
      ),
    );
    this.chart();
  }

  stepCard(s, f) {
    const w = stepWords(s, f);
    return hover(
      h(
        `div.buy${w.when ? (w.sure ? '.sure' : '.later') : ''}`,
        h('b', w.name),
        h('span', w.buys),
        w.cost ? h('em', big(w.cost, true)) : null,
        w.sure || !w.when ? null : h('small', `From ${s.from}% driverless`),
      ),
      [w.name, w.text, `${w.effect}. ${w.when ? `${w.when}.` : ''}`],
    );
  }

  chart() {
    const { box, shown: c } = this;
    if (!box?.isConnected || !box.clientWidth) return;
    if (!c.asIs) {
      put(box);
      return;
    }
    const series = Object.entries(LINES)
        .map(([k, [name, color]]) => {
          const rows = Array.isArray(c[k]) ? c[k] : c[k]?.rows;
          return rows?.length ? { name, color, points: curve(rows, c.asIs, c.f), main: k === 'steps' } : null;
        })
        .filter(Boolean),
      m = c.risks && account(c.steps.rows, c.asIs, c.f);
    if (c.risks && !m.put && series.every(q => q.points.every(p => Math.abs(p[1]) < 1000))) {
      put(box, h('p.wait', 'Nothing to draw: buying nothing is the best plan here, so every line would be flat.'));
      return;
    }
    put(
      box,
      payback(box, series, {
        years: 5,
        base: 'Keep it as it is',
        back: m?.net > 0 ? m.back : null,
        format: v => big(v, true),
      }),
    );
  }

  // Shows one year of the plan in 3D. The visitor's own site comes back with this page.
  watch(i) {
    const c = this.shown,
      own = this.app.config(),
      y = c.years[i];
    this.app.apply(cleanConfig({ ...c.steps.rows[i].cfg, share: y.share, volume: Math.min(90, y.volume) }), true);
    this.app.mode('live');
    this.away = { own, seen: JSON.stringify(this.app.config()) };
    this.app.say(`Year ${i + 1} of the plan. Your own site comes back when you return to "Make the case".`);
  }

  // The site as it is today, with the question what it can fix for free. The visitor's own site comes back with this page.
  free(c) {
    const own = this.app.config();
    this.app.apply(cleanConfig({ ...c.today, share: 0, volume: this.app.volumes().from }), true);
    this.app.answer('free');
    this.away = { own, seen: JSON.stringify(this.app.config()) };
    this.app.say('This is the site as it is today. Your own comes back when you return to "Make the case".');
  }

  /* ---------- the other pages ---------- */
  options(c) {
    const { list, rows } = optionTable(c);
    put(
      this.main,
      h(
        'div.tablebox',
        h(
          'table.compare.small',
          h(
            'thead',
            h(
              'tr',
              h('th'),
              list.map(o => h(`th${o.key === 'steps' ? '.mine' : ''}`, o.name, h('small', o.text))),
            ),
          ),
          h(
            'tbody',
            rows.map(([name, get, show, better]) => {
              const v = list.map(get),
                known = v.filter(x => x != null),
                best = better === 'low' ? Math.min(...known) : Math.max(...known);
              return h(
                'tr',
                h('th', name),
                list.map((o, i) =>
                  h(
                    `td${o.key === 'steps' ? '.mine' : ''}${better && v[i] != null && known.length > 1 && v[i] === best && name !== 'Money to buy' ? '.best' : ''}`,
                    h('b', v[i] == null ? '–' : show(v[i], o)),
                  ),
                ),
              );
            }),
          ),
        ),
      ),
      h('p.note', pacing(c)),
    );
  }

  risks(c) {
    const list = riskWords(c),
      low = Math.min(0, ...list.map(r => r.net)),
      all = Math.max(1, ...list.map(r => r.net)) - low,
      at = v => ((v - low) / all) * 100,
      worst = list.slice(1).reduce((a, b) => (b.net < a.net ? b : a)),
      fine = list.slice(1).filter(r => r.net > 0).length,
      room = headroom(c);
    put(
      this.main,
      h(
        'div.headline',
        h('b', `${fine} of ${list.length - 1}`),
        h(
          'span',
          `still leave you better off after five years. The one that hurts most: ${worst.name.toLowerCase()}.${room > 1 && room < 10 ? ` Prices can rise by ${Math.round((room - 1) * 100)}% before the plan stops paying back.` : ''}`,
        ),
      ),
      h(
        'div.risks',
        list.map((r, i) =>
          h(
            `div${i ? '' : '.base'}`,
            h('div', h('b', r.name), h('small', r.text)),
            h(
              'div.beam',
              { 'aria-hidden': 'true' },
              h(`i${r.net < 0 ? '.minus' : ''}`, {
                style: { left: `${at(Math.min(0, r.net))}%`, width: `${at(Math.abs(r.net)) - at(0)}%` },
              }),
              h('u', { style: { left: `${at(0)}%` } }),
            ),
            h('span', h('b', big(r.net, true)), h('small', r.net < 0 ? 'short after five years' : 'better off')),
            h(
              'span',
              h('b', r.back == null ? '–' : span(r.back)),
              h('small', r.back == null ? 'not paid back' : 'to pay back'),
            ),
          ),
        ),
      ),
      h(
        'p.note',
        'Each line changes one thing and leaves the rest. Prices and the staff saving are counted again, everything else is simulated again for all five years.',
      ),
      this.busiest(),
      this.limits(c),
    );
  }

  // How busy the busiest day in the client's own file is, next to what the case counts with.
  busiest() {
    const own = this.app.ownDays(),
      top = own && busiest(own);
    if (!top || top.more < 3) return null;
    const [low, high, step] = FIGURES.busy.range,
      busy = Math.min(high, Math.max(low, Math.round(top.more / step) * step));
    return h(
      'div.row.busiest',
      h('p.note', `In your file the busiest day has ${top.most} trucks, ${top.more}% more than a usual one.`),
      busy === this.f.busy ? null : button(`Count with ${busy}%`, () => this.set({ busy }), { cls: 'small' }),
    );
  }

  // For each machine: what the case counts with, and where it stops being worth it.
  limits(c) {
    const list = limitWords(c, c.cfg ?? this.app.config());
    if (!list.length) return null;
    const thin = thinnest(list);
    return h(
      'div.tablebox',
      h('h3', 'How wrong can the figures be?'),
      h('p.note', `In year 5, each kind of machine next to the same site without it. ${thin ?? ''}`),
      h(
        'table.compare.small.limits',
        h(
          'thead',
          h(
            'tr',
            ['', 'Counted with', 'Still worth it when it does', 'Or when one costs'].map(x => h('th', x)),
          ),
        ),
        h(
          'tbody',
          list.map(w =>
            h(
              'tr',
              h('th', w.name),
              h('td', w.now),
              h('td', w.slow ? h('b', `${w.slow} or more`) : w.alone ? '–' : 'Only pays together with the others'),
              h(
                'td',
                w.dear
                  ? h(
                      'b',
                      w.needed ? 'Needed to meet the targets' : w.dear.startsWith('no') ? w.dear : `up to ${w.dear}`,
                    )
                  : '–',
              ),
            ),
          ),
        ),
      ),
    );
  }

  // A draft to send to somebody outside.
  paper(kind) {
    const c = this.ready,
      told = {
        cfg: c.cfg,
        date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      };
    if (kind === 'walk') {
      saveFile('walk-your-yard.html', yardPaper(c, told), 'text/html');
      this.app.say('Saved. Print it and take it outside.', 'good');
      return;
    }
    if (kind === 'supplier') saveFile('request-for-a-price.html', supplierRequest(c, told), 'text/html');
    else
      saveFile(
        'handoff-terms.html',
        handoffTerms(c, (n, v) => this.app.days(n, v), told),
        'text/html',
      );
    this.app.say('Saved. It is a draft, so read it before you send it.', 'good');
  }

  next(c) {
    const app = this.app,
      acts = {
        data: ['Your data', 'upload', () => app.openData()],
        figures: ['Every figure', 'tune', () => this.show('figures')],
        free: ['Free fixes', 'clock', () => this.free(c)],
        fleet: ['Fleet size', 'truck', () => app.answer('route')],
        lanes: ['Which loads first?', 'route', () => app.answer('lanes')],
        walk: ['Yard list', 'download', () => this.paper('walk')],
        supplier: ['Supplier request', 'download', () => this.paper('supplier')],
        terms: ['Handoff terms', 'download', () => this.paper('terms')],
        trial: ['Did it work?', 'target', () => this.show('trial')],
      };
    put(
      this.main,
      h(
        'ol.next',
        nextSteps(c, { sample: !app.source() || app.madeUp() }).map((s, i) =>
          h(
            'li',
            h('i', String(i + 1)),
            h('div', h('b', s.title), h('p', s.text, s.url ? [' ', this.cite(s)] : null)),
            s.act ? button(acts[s.act][0], acts[s.act][2], { ico: acts[s.act][1], cls: 'small' }) : null,
          ),
        ),
      ),
    );
  }

  cite(x) {
    return h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.from);
  }

  figures() {
    const row = (key, x, value, on) => {
      const [min, max, step] = x.range ?? [0, 1e7, 5000],
        input = h('input', {
          type: 'number',
          min,
          max,
          step: 'any',
          value,
          'aria-label': x.name,
          onchange: () => {
            const v = Math.min(max, Math.max(min, +input.value || 0));
            input.value = v;
            on(v);
            tag();
          },
          onkeydown: e => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            input.value = Math.min(max, Math.max(min, +input.value + (e.key === 'ArrowUp' ? step : -step)));
            input.dispatchEvent(new Event('change'));
          },
        }),
        mark = h('i'),
        tag = () => {
          const own = +input.value !== x.value;
          mark.className = own ? 'own' : x.kind;
          mark.textContent = own ? 'Yours' : x.kind === 'source' ? 'Source' : 'Assumption';
        };
      tag();
      return h(
        'label.figure',
        h('span', h('b', x.name), h('small', x.text ?? '', x.url ? [x.text ? '. ' : '', this.cite(x)] : null)),
        h(
          'div',
          x.unit === '%' ? null : h('u', key in PRICES || x.unit === '$' ? '$' : ''),
          input,
          h('u', x.unit === '%' ? '%' : ''),
        ),
        mark,
      );
    };
    const site = ['wage', 'benefits', 'detRate', 'free'];
    put(
      this.main,
      h(
        'div.figures',
        h(
          'section',
          h('h3', 'What things cost to buy'),
          Object.entries(PRICES).map(([k, p]) =>
            row(k, p, this.f.price[k], v => this.set({ price: { ...this.f.price, [k]: v } })),
          ),
        ),
        h(
          'section',
          h('h3', 'How it is counted'),
          Object.entries(FIGURES).map(([k, x]) => row(k, x, this.f[k], v => this.set({ [k]: v }))),
          h('h3', 'From your site'),
          h(
            'div.site-dials',
            site.map(k => this.app.dial(k)),
          ),
          h(
            'div.row',
            button(
              'Reset the figures',
              () => {
                const { shares, who, start } = this.f;
                this.set({ ...defaults(), shares, who, start });
                this.drawSide();
                this.figures();
              },
              { ico: 'back', cls: 'small' },
            ),
          ),
          h('p.note', 'What equipment is still worth after five years is left out, and so are taxes and subsidies.'),
        ),
      ),
    );
  }
}
