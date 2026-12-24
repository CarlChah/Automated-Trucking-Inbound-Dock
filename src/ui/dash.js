// The live dashboard: a few numbers the user picks, and one panel beside them. Nothing here needs scrolling past the dock.
import { CASES, CHECKS, DAY } from '../config.js';
import { clock } from '../time.js';
import { doorPlan, hourLoad, hover, spark } from './charts.js';
import { button, count, h, icon, put, minutes, money, percent } from './dom.js';

// What leading dock and yard systems put first: time on site, waiting, doors, yard, on-time arrivals and detention, plus cost and security.
// good: the target. low: smaller is better.
const EARLY = 9 * 60; // before this, vans carry freight that came in the night, so the handoff time says little about today
export const CARDS = {
  turn: {
    name: 'Truck time on site',
    value: k => k.all.turn,
    show: minutes,
    good: 120,
    low: true,
    note: () => 'gate to gate, target 2 h',
  },
  empty: {
    name: 'Arrival to empty trailer',
    value: k => k.toEmpty,
    show: minutes,
    good: 240,
    low: true,
    note: k => (k.toEmptyMax ? `longest ${minutes(k.toEmptyMax)}` : 'target 4 h'),
  },
  handoff: {
    name: 'Truck to van',
    value: k => k.vans.handoff,
    show: minutes,
    good: 240,
    low: true,
    early: true,
    note: (k, sim, t) =>
      k.vans.quick == null
        ? 'from the truck gate to a leaving van'
        : t < EARLY
          ? 'night freight goes first'
          : `${percent(k.vans.quick)} within 4 h`,
  },
  vans: {
    name: 'Vans sent out',
    value: k => k.vans.out,
    show: count,
    note: k => (k.vans.planned ? `of ${k.vans.planned} planned today` : 'no last mile today'),
  },
  vanTime: {
    name: 'Vans left on time',
    value: k => k.vans.onTime,
    show: percent,
    good: 90,
    note: k => (k.vans.late ? `${k.vans.late} left late` : 'within 15 min of the plan'),
  },
  waiting: {
    name: 'Freight waiting for a van',
    value: k => k.vans.waiting,
    show: count,
    note: k => `pallets, ${count(k.vans.ready)} of them sorted`,
  },
  vanFill: { name: 'Van space used', value: k => k.vans.fill, show: percent, good: 90, note: () => 'of a full load' },
  onTime: {
    name: 'Trucks on time',
    value: k => k.onTime,
    show: percent,
    good: 85,
    note: () => 'within 30 min of the slot',
  },
  wait: {
    name: 'Wait for a door',
    value: k => k.doorWait ?? k.dwell,
    show: minutes,
    good: 30,
    low: true,
    note: k => (k.doorWait == null ? 'trailers in the yard' : 'trucks that stay with the trailer'),
  },
  doors: {
    name: 'Doors in use',
    value: k => k.doorUse,
    show: percent,
    note: (k, sim) => `${k.doorsNow} of ${sim.doors.length} right now`,
  },
  yard: {
    name: 'Yard spaces taken',
    value: (k, sim) => (100 * k.yardNow) / sim.stalls.length,
    show: percent,
    good: 85,
    low: true,
    note: (k, sim) => `${k.yardNow} of ${sim.stalls.length} stalls`,
  },
  moves: {
    name: 'Moves per yard tractor',
    value: k => k.moves,
    show: v => (v == null ? '–' : v.toFixed(1)),
    note: () => 'in 8 hours',
  },
  pallets: {
    name: 'Pallets received',
    value: k => k.pallets,
    show: count,
    note: k => `${k.unloaded} of ${k.total} trucks unloaded`,
  },
  out: {
    name: 'Trucks leaving with a load',
    value: k => k.out.pct,
    show: percent,
    note: k => `${count(k.out.loads)} ${k.out.loads === 1 ? 'trailer' : 'trailers'} loaded`,
  },
  staging: {
    name: 'Staging floor',
    value: (k, sim) => (100 * k.staging.now) / sim.cfg.staging,
    show: percent,
    good: 85,
    low: true,
    note: (k, sim) => `${count(k.staging.now)} of ${sim.cfg.staging} pallets`,
  },
  cold: {
    name: 'Cold trailers kept too long',
    value: k => k.reefers.late,
    show: count,
    good: 0,
    low: true,
    note: k => `of ${k.reefers.n} refrigerated`,
  },
  careful: {
    name: 'Cost of careful driving',
    value: k => (k.care.moves ? k.care.perTruck : null),
    show: v => (v == null ? '–' : `${v.toFixed(1)} min`),
    note: k => `a truck, with ${count(k.care.stops)} stops for people`,
  },
  joins: {
    name: 'Wait to be connected',
    value: k => (k.joins.by ? k.joins.wait : null),
    show: minutes,
    good: 10,
    low: true,
    note: k =>
      !k.joins.by
        ? 'nobody has to walk up to a trailer'
        : k.joins.now
          ? `${k.joins.now} waiting for a person now`
          : `${count(k.joins.n)} times a person did it`,
  },
  security: {
    name: 'Trucks verified',
    value: k => k.link.checked - k.link.reviewed - k.link.breaches,
    show: count,
    bad: k => k.link.breaches > 0,
    note: k =>
      k.link.breaches
        ? `${k.link.breaches} got in unnoticed`
        : k.link.reviewed
          ? `${k.link.reviewed} stopped and reviewed`
          : 'none stopped',
  },
  paced: {
    name: 'Arrivals re-timed',
    value: k => k.link.paced,
    show: count,
    note: () => 'waited on the road, not in the yard',
  },
  detention: {
    name: 'Detention',
    value: k => k.detention,
    show: money,
    good: 250,
    low: true,
    note: k => (k.risk ? `${k.risk} close to the limit` : `${k.all.held} trucks past free time`),
  },
  perPallet: {
    name: 'Cost per pallet',
    value: k => k.costPerPallet,
    show: v => (v == null ? '–' : `$${v.toFixed(2)}`),
    low: true,
    note: k => (k.out.loads ? 'pallets in and out' : 'everything included'),
  },
  cost: {
    name: 'Cost so far today',
    value: k => k.cost,
    show: money,
    note: k => `${money(k.labor)} people, ${money(k.equipment)} robots`,
  },
  labor: { name: 'Staff hours', value: k => k.laborHours, show: count, note: () => 'floor, yard, gate and checks' },
};

export const ROLES = {
  site: { name: 'Handoff', cards: ['handoff', 'turn', 'pallets', 'vans', 'vanTime', 'security'] },
  dock: { name: 'Doors', cards: ['turn', 'empty', 'wait', 'doors', 'pallets', 'onTime'] },
  vans: { name: 'Last mile', cards: ['handoff', 'vans', 'vanTime', 'waiting', 'vanFill', 'cost'] },
  yard: { name: 'Yard', cards: ['yard', 'wait', 'moves', 'turn', 'paced', 'security'] },
  money: { name: 'Money', cards: ['cost', 'perPallet', 'detention', 'labor', 'pallets', 'turn'] },
};

const TABS = [
  ['inbound', 'On the way'],
  ['doors', 'Doors'],
  ['vans', 'Last mile'],
  ['security', 'Security'],
  ['time', 'Time and load'],
  ['fix', 'What to fix'],
  ['alerts', 'Alerts'],
];
const STATE = {
  planned: 'On its way',
  approach: 'Arriving',
  gateQueue: 'In line at the gate',
  toGate: 'Pulling up to the gate',
  gate: 'At the gate',
  flagged: 'Stopped at the gate',
  review: 'Being reviewed',
  toBay: 'Driving to a holding bay',
  waiting: 'Waiting for a door',
  toDrop: 'Parking its trailer',
  hooking: 'Taking a parked trailer',
  toDoor: 'Backing into a door',
  docked: 'At the door, not started',
  unloading: 'Unloading',
  toLoad: 'Empty, waiting for a load',
  loading: 'Being loaded for the way out',
  paperwork: 'Signing out',
  pull: 'Empty, waiting for a tractor',
  pulling: 'Leaving the door',
  padQueue: 'Waiting for a launch pad',
  toPad: 'Driving to a launch pad',
  launchCheck: 'Launch inspection',
  held: 'Holding for the weather',
  leaving: 'Leaving',
  gone: 'Gone',
  fetching: 'Being moved to a door',
  empty: 'Empty, in the yard',
  claimed: 'Empty, being picked up',
  scheduled: 'Booked',
};

const VAN_STATE = {
  booked: 'Planned',
  coming: 'On its way here',
  toSpot: 'Driving in',
  spot: 'Waiting for its load',
  toBay: 'Backing into a bay',
  loading: 'Loading',
  leaving: 'Out for delivery',
  gone: 'Out for delivery',
};

const FULL = {
  pull: 'Loaded, waiting for a tractor',
  empty: 'Loaded, ready for a truck',
  claimed: 'Loaded, being picked up',
};

// connecting or disconnecting a trailer
const joining = u => {
  const on = u.home ? !u.towing : u.st === 'hooking',
    { by, t1 } = u.join;
  if (t1 == null) return `Waiting for somebody to ${on ? 'connect' : 'disconnect'} the trailer`;
  if (by === 'driver') return on ? 'Connecting the trailer' : 'Disconnecting the trailer';
  return `${by === 'arm' ? 'Its robot arm' : 'A person'} ${on ? 'connects' : 'disconnects'} the trailer`;
};
export const stateOf = u =>
  (u.join && joining(u)) ||
  (u.full && FULL[u.st]) ||
  (u.home
    ? u.st === 'fetch'
      ? 'Fetching a trailer'
      : u.st === 'tow'
        ? `Towing ${u.towing?.id ?? 'a trailer'}`
        : u.st === 'home'
          ? 'Driving back'
          : 'Ready'
    : ((u.van ? VAN_STATE : STATE)[u.st] ?? u.st));

export class Dash {
  constructor({ app, store }) {
    this.app = app;
    this.store = store;
    this.badge = 0;
    const saved = store.get('cards');
    this.cards =
      Array.isArray(saved) && saved.length && saved.every(k => Object.hasOwn(CARDS, String(k)))
        ? saved
        : [...ROLES.site.cards];
    this.tab = 'inbound';
  }

  mount(cards, tabs, panel) {
    Object.assign(this, { cardBox: cards, tabBox: tabs, panel });
    this.drawTabs();
  }

  /* ---------- number cards ---------- */
  drawCards(k, sim, history, t) {
    const upTo = Math.floor(Math.max(0, t) / 30);
    put(
      this.cardBox,
      ...this.cards.map(key => {
        const c = CARDS[key],
          v = c.value(k, sim),
          state =
            c.early && t < EARLY
              ? ''
              : c.bad
                ? c.bad(k)
                  ? 'bad'
                  : 'good'
                : c.good == null || v == null
                  ? ''
                  : (c.low ? v <= c.good : v >= c.good)
                    ? 'good'
                    : (c.low ? v <= c.good * 1.35 : v >= c.good * 0.88)
                      ? 'warn'
                      : 'bad';
        const el = h(
            `div.card${state ? `.${state}` : ''}`,
            h('span.name', c.name),
            h('b', c.show(v)),
            h('small', c.note(k, sim, t)),
          ),
          past = history?.[key]?.slice(0, upTo + 1);
        if (past?.filter(x => x != null).length > 2)
          el.append(spark([...past, ...Array(Math.max(0, 48 - upTo)).fill(null)]));
        return state
          ? hover(el, [
              c.name,
              {
                good: 'On target',
                warn: 'Close to the limit',
                bad: key === 'security' ? 'Someone got in unnoticed' : 'Misses its target',
              }[state],
            ])
          : el;
      }),
    );
  }

  chooser() {
    // which numbers to show: a role, or any six
    const pick = new Set(this.cards),
      list = h('div.picks'),
      draw = () => {
        put(
          list,
          ...Object.entries(CARDS).map(([key, c]) =>
            h(
              'button.pick',
              {
                type: 'button',
                'aria-pressed': String(pick.has(key)),
                disabled: !pick.has(key) && pick.size >= 6,
                onclick: () => {
                  pick.has(key) ? pick.size > 1 && pick.delete(key) : pick.add(key);
                  apply();
                },
              },
              icon('check', 14),
              c.name,
            ),
          ),
        );
      },
      apply = () => {
        this.cards = Object.keys(CARDS).filter(k => pick.has(k));
        this.store.set('cards', this.cards);
        draw();
        this.app.refresh(true);
      };
    draw();
    return h(
      'div',
      h('p.note', 'Pick up to six numbers, or start from a role.'),
      h(
        'div.row',
        Object.values(ROLES).map(r =>
          button(r.name, () => {
            pick.clear();
            r.cards.forEach(k => pick.add(k));
            this.cards = [...r.cards];
            this.store.set('cards', this.cards);
            draw();
            this.app.refresh(true);
          }),
        ),
      ),
      list,
    );
  }

  /* ---------- panels ---------- */
  drawTabs() {
    put(
      this.tabBox,
      ...TABS.map(([k, name]) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(this.tab === k),
            onclick: () => {
              this.tab = k;
              this.key = null;
              this.drawTabs();
              this.app.refresh(true);
            },
          },
          name,
          k === 'alerts' && this.badge ? h('i.badge', String(this.badge)) : null,
        ),
      ),
    );
  }

  drawPanel(k, sim, t) {
    const n = sim.log.filter(e => (e.kind === 'bad' || e.kind === 'warn') && e.t >= 0).length;
    if (n !== this.badge) {
      this.badge = n;
      this.drawTabs();
    }
    this[this.tab](k, sim, t);
  }

  // The road to the dock: every truck still on its way, placed by how long it has left.
  inbound(k, sim, t) {
    const span = 180,
      lanes = ['North lane', 'East lane', 'West lane'],
      list = sim.trucks
        .filter(
          u =>
            (u.st === 'scheduled' || u.st === 'planned' || u.st === 'approach') &&
            u.arrive > t &&
            u.arrive - t < span &&
            !u.stranger,
        )
        .sort((a, b) => a.arrive - b.arrive),
      rows = lanes.map(() => []);
    const lane = u => {
      let n = 0;
      for (const c of u.id) n = (n * 7 + c.charCodeAt(0)) >>> 0;
      return n % 3;
    };
    list.forEach(u => rows[lane(u)].push(u));
    const next = list[0],
      truck = u => {
        const p = 1 - (u.arrive - t) / span,
          el = h(
            `button.dot${u.driverless ? '.av' : ''}${u.paced ? '.paced' : ''}`,
            {
              type: 'button',
              style: { left: `${2 + p * 92}%` },
              'aria-label': `${u.id}, arrives ${clock(u.arrive)}`,
              onclick: () => this.app.select(u.key),
            },
            icon(u.driverless ? 'driverless' : 'truck', 15),
          );
        return hover(el, [
          `${u.id} · ${clock(u.arrive)}`,
          `${Math.round(((u.arrive - t) / 60) * 58)} miles to go`,
          u.paced
            ? `Asked to come ${Math.round(u.paced)} min later`
            : u.st === 'planned'
              ? 'Slot confirmed'
              : u.driverless && sim.cfg.link
                ? 'Confirms its slot 45 min out'
                : 'No live link',
        ]);
      };
    put(
      this.panel,
      h(
        'div.road',
        h(
          'div.lanes',
          rows.map((r, i) => h('div.corridor', h('span', lanes[i]), h('div.track', r.map(truck)))),
          h(
            'div.scale',
            ['3 h', '2 h', '1 h', 'Gate'].map(x => h('span', x)),
          ),
        ),
        h(
          'div.facts',
          h('div', h('b', String(list.length)), h('span', 'trucks in the next 3 hours')),
          h('div', h('b', next ? `${next.id}, ${clock(next.arrive)}` : 'None'), h('span', 'next to arrive')),
          h(
            'div',
            h('b', sim.offline() ? 'Link down' : sim.cfg.link ? String(k.link.paced) : 'Off'),
            h(
              'span',
              sim.offline() ? 'no live arrival times' : sim.cfg.link ? 'asked to come later today' : 'fleet link',
            ),
          ),
        ),
      ),
    );
  }

  doors(k, sim, t) {
    put(
      this.panel,
      h(
        'div.legend',
        h('span.k.av', 'Driverless'),
        h('span.k.driver', 'With a driver'),
        sim.cfg.outbound ? h('span.k.outgoing', 'Loading') : null,
        h('span.k.idle', 'Waiting at the door'),
        h('span.k.out', 'Out of service'),
      ),
      h('div.fill'),
    );
    this.panel.lastChild.append(
      doorPlan(this.panel.lastChild, sim.doors, t, Math.max(DAY, Math.ceil(t / 60) * 60), u =>
        this.app.select(u.trailer ? `${u.key}|t` : u.key),
      ),
    );
  }

  // Freight on its way through the building, the van bays, and the next vans to leave.
  vans(k, sim, t) {
    const L = sim.lastMile;
    if (!L.share) {
      put(
        this.panel,
        h(
          'p.note',
          'Everything goes into storage today. Open the last-mile step in the set-up to send freight straight out on vans.',
        ),
      );
      return;
    }
    const inside = sim.trucks.reduce((a, u) => {
      if (u.tl.arrive == null || u.tl.unloaded != null) return a;
      const x = u.dropped ?? u;
      return a + u.pallets * (x.st === 'unloading' ? 1 - Math.min(1, (t - x.tl.start) / x.tl.need) : 1);
    }, 0);
    const steps = [
      ['truck', 'On trailers', inside],
      ['box', 'On the floor', sim.stockAt(t)],
      ['sort', 'Being sorted', k.vans.unsorted],
      ['check', 'Ready for a van', k.vans.ready],
      ['van', 'Out today', k.vans.pallets],
    ];
    const bays = [...L.bays].sort((a, b) => a.x - b.x),
      next = L.vans
        .filter(v => ['booked', 'coming', 'toSpot', 'spot', 'toBay', 'loading'].includes(v.st) && v.due > t - 200)
        .sort((a, b) => a.due - b.due)
        .slice(0, 5);
    put(
      this.panel,
      h(
        'div.pipe',
        steps.map(([ico, name, n], i) => [
          i ? h('span.arrow', icon('next', 12)) : null,
          h('div', icon(ico, 17), h('b', count(n)), h('span', name)),
        ]),
      ),
      h(
        'div.split.wide',
        h(
          'div',
          h('h4', 'Van bays'),
          h(
            'div.bays',
            bays.map(b => {
              const v = b.unit,
                p = v?.st === 'loading' ? Math.min(1, (t - v.tl.start) / v.tl.need) : v?.st === 'leaving' ? 1 : 0;
              return h(
                `button.bay${v ? '.busy' : ''}`,
                {
                  type: 'button',
                  disabled: !v,
                  onclick: () => this.app.select(v.key),
                  'aria-label': v ? `Bay ${b.id.slice(1)}: ${v.id}, ${stateOf(v)}` : `Bay ${b.id.slice(1)}, free`,
                },
                h('i', { style: { height: `${p * 100}%` } }),
                h('span', v ? v.id : b.id.slice(1)),
              );
            }),
          ),
        ),
        h(
          'div',
          h('h4', 'Next to leave'),
          h(
            'ol.log',
            next.length
              ? next.map(v =>
                  h(
                    `li${t > v.due + 15 ? '.warn' : ''}`,
                    h('time', clock(v.due)),
                    h('span', `${v.id} · ${stateOf(v)}`),
                  ),
                )
              : h('li', h('span', 'No more vans today.')),
          ),
        ),
      ),
    );
  }

  time(k, sim, t) {
    const st = k.stages,
      total = st.gate + st.yard + st.door + st.unload,
      parts = [
        ['gate', 'Gate', 'At the gate'],
        ['yard', 'Yard', 'In the yard, waiting for a door'],
        ['door', 'At door', 'At the door, waiting for hands'],
        ['unload', 'Unloading', 'Being unloaded'],
      ];
    const arriving = Array(24).fill(0),
      able = Array(24).fill(0),
      c = sim.cfg;
    for (const u of sim.scored) if (u.arrive >= 0 && u.arrive < DAY) arriving[Math.floor(u.arrive / 60)] += u.pallets;
    const loose = c.floor / 100,
      speed = (p, box) => (p || box ? 1 / ((1 - loose) / (p || 1e9) + (loose * CASES) / (box || 1e9)) : 0) || 0;
    for (let i = 0; i < 24; i++)
      able[i] =
        (sim.onShift(i * 60 + 1) ? c.crews * speed(c.rate, c.caseRate) * 0.85 : 0) +
        c.robots * c.robotRate * 0.85 +
        ((c.caseRobots * c.caseRobotRate) / CASES) * 0.85;
    const worst = parts.slice(0, 3).sort((a, b) => st[b[0]] - st[a[0]])[0],
      hint = {
        gate: 'The gate is the slowest wait.',
        yard: 'Trailers wait longest for a free door or tractor.',
        door: 'Trailers wait longest at the door for a robot or a crew.',
      }[worst[0]];
    put(
      this.panel,
      h(
        'div.split',
        h(
          'div',
          h('h4', 'From the gate to an empty trailer'),
          total
            ? h(
                'div.stages',
                parts.map(([key, name, text]) =>
                  hover(
                    h(
                      `div.${key}`,
                      { style: { flex: `${Math.max(st[key], total * 0.06)} 1 0` } },
                      h('b', minutes(st[key])),
                      h('span', name),
                    ),
                    [text, minutes(st[key])],
                  ),
                ),
              )
            : h('p.note', 'Shows once the first trailer is empty.'),
          total ? h('p.note', `${minutes(total)} on average. ${hint}`) : null,
        ),
        h('div', h('h4', 'Pallets arriving each hour, and what the team can unload'), h('div.fill')),
      ),
    );
    const box = this.panel.querySelector('.fill');
    box.append(hourLoad(box, arriving, able, t));
  }

  alerts(k, sim) {
    const only = this.only ?? 'important',
      top = this.panel.querySelector('.log')?.scrollTop ?? 0,
      list = sim.log.filter(e => e.t >= 0 && (only === 'all' || e.kind === 'bad' || e.kind === 'warn')).slice(0, 120);
    const rows = h(
      'ol.log',
      list.length
        ? list.map(e => h(`li.${e.kind}`, h('time', clock(e.t)), h('span', e.text)))
        : h('li', h('span', 'Nothing yet.')),
    );
    put(
      this.panel,
      h(
        'div.legend',
        [
          ['important', 'Needs attention'],
          ['all', 'Everything'],
        ].map(([v, name]) =>
          h(
            'button.chip',
            {
              type: 'button',
              'aria-pressed': String(only === v),
              onclick: () => {
                this.only = v;
                this.app.refresh(true);
              },
            },
            name,
          ),
        ),
      ),
      rows,
    );
    rows.scrollTop = top;
  }

  fix(k, sim) {
    const key = this.app.fixKey();
    if (this.key === `fix${key}`) return;
    this.key = `fix${key}`;
    const { now, moves, met } = this.app.advice(),
      row = m =>
        h(
          'div.move',
          h(
            'div',
            h('b', m.text),
            h(
              'span',
              `${minutes(now.k.all.turn)} on site becomes ${minutes(m.k.all.turn)}. Trailers are empty after ${minutes(m.k.toEmpty)}, and a day costs ${money(Math.abs(m.k.cost - now.k.cost))} ${m.k.cost <= now.k.cost ? 'less' : 'more'}.`,
            ),
          ),
          button('Try it', () => this.app.apply({ [m.key]: m.value }), { cls: 'small' }),
        );
    put(
      this.panel,
      h(
        'div.scroll',
        h(
          'p.note',
          met
            ? 'This dock meets its targets on a typical day. These single changes make it cheaper:'
            : 'The single changes that help most, each one tested on five typical days:',
        ),
        moves.length ? moves.map(row) : h('p', 'No single change makes this dock better or cheaper.'),
        button('Find the best set-up', () => this.app.mode('improve'), { ico: 'target', cls: 'small' }),
      ),
    );
  }

  security(k, sim, t) {
    const u = this.app.checked();
    const id = u ? `${u.key}|${u.st}|${k.link.checked}|${sim.offline()}` : `none|${k.link.checked}`;
    if (this.key === `sec${id}`) return;
    this.key = `sec${id}`;
    const L = k.link,
      facts = h(
        'div.facts',
        h('div', h('b', count(L.checked)), h('span', 'driverless arrivals checked')),
        h('div', h('b', count(L.reviewed)), h('span', 'stopped at the gate')),
        h('div', h('b', count(L.blocked)), h('span', 'sent away')),
        h(`div${L.breaches ? '.bad' : ''}`, h('b', count(L.breaches)), h('span', 'got in unnoticed')),
      );
    if (!u) {
      put(
        this.panel,
        h(
          'div.secure',
          facts,
          h(
            'p.note',
            sim.cfg.share || sim.scored.some(x => x.driverless)
              ? 'The first driverless truck has not reached the gate yet.'
              : 'There are no driverless trucks today. Raise the share in the set-up.',
          ),
        ),
      );
      return;
    }
    const box = h('div.checks', h('p.note', 'Checking the signature…')),
      wrap = h(
        'div.secure',
        facts,
        h(
          'div.who',
          h('b', u.id),
          h('span', stateOf(u)),
          button('See the message', () => this.app.message(u), { cls: 'small', ico: 'eye' }),
        ),
        box,
      );
    put(this.panel, wrap);
    this.app
      .verify(u)
      .then(r => {
        const uses = sim.offline() ? Object.keys(CHECKS) : this.app.checksInUse();
        put(
          box,
          ...r.checks.map(c => {
            const used = uses.includes(c.key);
            return h(
              `div.${!used ? 'skip' : c.ok ? 'ok' : 'no'}`,
              icon(!used ? 'eye' : c.ok ? 'check' : 'close', 15),
              h('span', h('b', CHECKS[c.key].name), h('small', used ? c.why : 'Not checked at this security level')),
            );
          }),
        );
      })
      .catch(() => put(box, h('p.note', 'This browser cannot run the signature check here.')));
  }
}
