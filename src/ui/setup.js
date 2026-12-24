// The set-up deck: big choices first, fine tuning one tab further. Every change goes through `change(set, focus)`.
import {
  DEFAULTS,
  FLEETS,
  FREIGHT,
  PATTERNS,
  RANGES,
  SECURITY,
  SETUPS,
  WAVES,
  TEAM,
  WEATHER,
  atOnce,
  clampSetting,
  rosterOf,
  since,
  startsAt,
  wholeShift,
} from '../config.js';
import { QUESTIONS, STYLES } from '../answers.js';
import { handsOff } from '../advisor.js';
import { BUSINESSES } from '../business.js';
import { LAYOUTS } from '../site.js';
import { h, icon, put, s } from './dom.js';

const hour = v => `${String(v % 24).padStart(2, '0')}:00`,
  pct = v => `${v}%`,
  dollars = v => `$${v}`,
  mins = v => `${v} min`,
  each = v => `${v}/h`;
// label, how to print the value, and which part of the dock to look at when it changes
const CONTROLS = {
  volume: ['Trucks a day', null, 'gate'],
  share: ['Driverless trucks', pct, 'gate'],
  dropShare: ['Driver trucks that drop', pct, 'yard'],
  reefer: ['Refrigerated', pct, 'doors'],
  floor: ['Floor-loaded', pct, 'doors'],
  outbound: ['Trailers loaded again', pct, 'doors'],
  outPallets: ['Pallets on each load out', null, 'doors'],
  threat: ['Arrivals with a problem', pct, 'gate'],
  reviewMin: ['Remote review', mins, 'gate'],
  assist: ['Moves that need remote help', pct, 'yard'],
  assistMin: ['Length of remote help', mins, 'yard'],
  avPace: ['Speed next to a driver', pct, 'yard'],
  avGap: ['Extra room it keeps', v => `${v} ft`, 'yard'],
  footfall: ['People crossing, per hour', null, 'yard'],
  avStop: ['Stop for a person', v => `${v} s`, 'yard'],
  routeMiles: ['One way', v => `${v} miles`],
  routeSpeed: ['Average speed, with stops', v => `${v} mph`],
  uptime: ['Part of the day it can work', pct],
  doors: ['Doors', null, 'doors'],
  autoDoors: ['Kept for driverless', null, 'doors'],
  stalls: ['Yard stalls', null, 'yard'],
  pads: ['Launch pads', null, 'gate'],
  yardTractors: ['Yard tractors', null, 'yard'],
  yardHands: ['People for it', null, 'yard'],
  staging: ['Staging floor, pallets', null, 'inside'],
  crews: ['Unloading crews', null, 'inside'],
  lifts: ['Forklift drivers', null, 'inside'],
  shiftHours: ['Staffed hours', v => `${v} h`, 'inside'],
  shiftStart: ['First shift starts', hour, 'inside'],
  robots: ['Pallet robots', null, 'inside'],
  caseRobots: ['Case robots', null, 'inside'],
  carts: ['Put-away carts', null, 'inside'],
  lastMile: ['Goes straight out on vans', pct, 'vans'],
  vanBays: ['Van bays', null, 'vans'],
  cap: ['Most trucks booked an hour', v => (v ? String(v) : 'No limit'), 'gate'],
  sorters: ['Sorters, on shift', null, 'sort'],
  sortRobots: ['Sorting robots', null, 'sort'],
  sortRate: ['Sorter, pallets', each],
  sortRobotRate: ['Sorting robot, pallets', each],
  sortDay: ['Sorting robot, per day', dollars],
  bayDay: ['Van bay, per day', dollars],
  rate: ['Crew, pallets', each],
  caseRate: ['Crew, loose cases', each],
  robotRate: ['Pallet robot, pallets', each],
  caseRobotRate: ['Case robot, cases', each],
  liftRate: ['Forklift, pallets', each],
  cartRate: ['Cart, pallets', each],
  stormStart: ['Starts at', hour, 'overview'],
  stormHours: ['Lasts', v => `${v} h`, 'overview'],
  doorsDown: ['Doors out, 09:00 to 13:00', null, 'doors'],
  late: ['Drivers with a long delay', pct],
  noShow: ['No-shows', pct],
  qc: ['Full quality checks', pct, 'doors'],
  qcMin: ['Length of a check', mins],
  fault: ['Robot stops', pct, 'inside'],
  faultMin: ['Time to restart', mins],
  driverSpread: ['Driver arrivals, ±', mins],
  avSpread: ['Driverless arrivals, ±', mins],
  gateManual: ['Staffed gate', mins, 'gate'],
  gateAuto: ['Automated gate', mins, 'gate'],
  launchMin: ['Launch inspection', mins, 'gate'],
  reeferMax: ['Cold trailer may wait', mins],
  free: ['Free time', mins],
  detRate: ['Detention, per hour', dollars],
  wage: ['Wage, per hour', dollars],
  benefits: ['Benefits on top', pct],
  robotDay: ['Robot, per day', dollars],
  cartDay: ['Cart, per day', dollars],
  tractorDay: ['Yard tractor, per day', dollars],
  yardDay: ['Self-driving yard tractor, per day', dollars],
  armDay: ['Robot arm on it, per day', dollars],
  gateDay: ['Automated gate, per day', dollars],
  doorDay: ['Door, per day', dollars],
  stallDay: ['Stall, per day', dollars],
};

const SPEEDS = [
    'rate',
    'caseRate',
    'robotRate',
    'caseRobotRate',
    'liftRate',
    'cartRate',
    'sortRate',
    'sortRobotRate',
    'gateManual',
    'gateAuto',
    'launchMin',
    'outPallets',
  ],
  LIMITS = ['free', 'reeferMax', 'driverSpread'];
const COSTS = [
  'wage',
  'benefits',
  'detRate',
  'robotDay',
  'cartDay',
  'tractorDay',
  'yardDay',
  'armDay',
  'gateDay',
  'doorDay',
  'stallDay',
  'sortDay',
  'bayDay',
];
export const LIVERY = ['#17a673', '#2f7df6', '#e4572e', '#8b5cf6', '#f2b705', '#eef0f2'];

export class Setup {
  constructor({ cfg, change, hasData, openData, match, livery, goal, worth, story }) {
    Object.assign(this, { cfg, change, hasData, openData, match, livery, goal, worth, story });
    this.step = 'ask';
    this.parts = new Map();
  }

  steps() {
    return [
      ['ask', 'Your question'],
      ['start', 'Start from'],
      ['trucks', 'Trucks'],
      ['drive', 'How they drive'],
      ['link', 'Fleet link & security'],
      ['site', 'Doors and yard'],
      ['vans', 'Last mile'],
      ['team', 'Robots and people'],
      ['bad', 'When it goes wrong'],
      ['rules', 'Speeds and limits'],
      ['costs', 'Costs'],
    ];
  }

  dial(key) {
    // label, value, minus, plus and a slider in one
    const [label, format, focus] = CONTROLS[key],
      [min, max, step] = RANGES[key],
      id = `f-${key}`,
      off = this.locked(key),
      v = this.cfg()[key];
    const out = h('output', { for: id }, format ? format(v) : String(v)),
      slide = h('input', {
        id,
        type: 'range',
        min,
        max,
        step,
        value: v,
        disabled: !!off,
        oninput: () => set(+slide.value),
      });
    const set = n => {
        const x = clampSetting(key, Math.round(n / step) * step);
        slide.value = x;
        paint(x);
        this.change({ [key]: x, ...this.along(key, x) }, focus);
        if (['crews', 'shiftStart', 'shiftHours'].includes(key)) this.showCrews?.(key);
      },
      paint = x => {
        out.textContent = format ? format(x) : String(x);
        slide.style.setProperty('--p', `${((x - min) / (max - min)) * 100}%`);
      };
    const nudge = d =>
      h(
        'button.nudge',
        {
          type: 'button',
          disabled: !!off,
          'aria-label': `${label}: ${d > 0 ? 'more' : 'less'}`,
          onclick: () => set(+slide.value + d * step),
        },
        d > 0 ? '+' : '−',
      );
    paint(v);
    this.parts.set(key, x => {
      slide.value = x;
      paint(x);
    });
    return h(
      `div.dial${off ? '.off' : ''}`,
      { title: off || null },
      h('label', { for: id }, label),
      h('div.val', nudge(-1), out, nudge(1)),
      slide,
    );
  }

  // Crews with their own hours move along with the first shift.
  along(key, x) {
    const c = this.cfg(),
      starts = key === 'shiftStart' && rosterOf(c);
    return starts ? { roster: starts.map(h => (h - c.shiftStart + x + 24) % 24).join() } : {};
  }

  // One number of crews for the whole shift, or how many start at each hour. → the box and the switch between the two
  crewPlan() {
    const box = h('div.crewplan'),
      side = h('div'), // where the switch is when every crew works the whole shift
      say = h => `${hour(h)} to ${hour(h + TEAM / 60)}`,
      use = starts => {
        this.change(starts ? startsAt(this.cfg(), starts) : { roster: '' }, 'inside');
        this.showCrews();
      },
      nudge = (text, label, starts) =>
        h('button.nudge', { type: 'button', 'aria-label': label, disabled: !starts, onclick: () => use(starts) }, text),
      flip = () => {
        const c = this.cfg(),
          on = !!rosterOf(c),
          off = !c.crews || c.shiftHours * 60 <= TEAM;
        return h(
          `button.switch${off ? '.off' : ''}`,
          {
            type: 'button',
            role: 'switch',
            'aria-checked': String(on),
            disabled: off,
            title: off ? 'Needs crews and more than one shift of eight hours' : null,
            onclick: () => use(on ? null : wholeShift(c)),
          },
          h('i'),
          h('span', h('b', 'Crews start at different times'), h('small', 'Each works eight hours')),
        );
      };
    this.showCrews = key => {
      put(side, rosterOf(this.cfg()) ? null : flip());
      if (key === 'crews') return; // the slider is in the visitor's hand
      const c = this.cfg(),
        starts = rosterOf(c);
      box.classList.toggle('on', !!starts);
      if (!starts) return put(box, this.dial('crews'));
      const held = [...box.querySelectorAll('button')].indexOf(document.activeElement);
      const hours = [...new Set(starts)],
        room = c.shiftHours === 24 ? 23 : c.shiftHours - TEAM / 60,
        free = Array.from({ length: room + 1 }, (_, i) => (c.shiftStart + i) % 24).filter(h => !hours.includes(h)),
        middle = free[free.length >> 1],
        fits = list => (list.length && atOnce(list) <= RANGES.crews[1] ? list : null),
        // the next hour that no other crew starts at
        move = (h, by) => {
          const from = since(h, c.shiftStart),
            to = free
              .filter(x => (since(x, c.shiftStart) - from) * by > 0)
              .sort((a, b) => by * (since(a, c.shiftStart) - since(b, c.shiftStart)))[0];
          return to == null ? null : fits(starts.map(x => (x === h ? to : x)));
        };
      put(
        box,
        flip(),
        hours.map(at => {
          const n = starts.filter(x => x === at).length;
          return h(
            'div.crewrow',
            nudge('‹', `${say(at)}: start earlier`, move(at, -1)),
            h('span', say(at)),
            nudge('›', `${say(at)}: start later`, move(at, 1)),
            nudge('−', `${say(at)}: one crew less`, fits(starts.toSpliced(starts.indexOf(at), 1))),
            h('output', String(n)),
            nudge('+', `${say(at)}: one crew more`, fits([...starts, at])),
          );
        }),
        middle != null && hours.length < 4 && fits([...starts, middle])
          ? h('button.link', { type: 'button', onclick: () => use([...starts, middle]) }, 'Add a start')
          : null,
      );
      box.querySelectorAll('button')[held]?.focus(); // so that a key can be pressed again
    };
    this.showCrews();
    return [box, side];
  }

  locked(key) {
    // why a control has no effect right now, or an empty string
    const c = this.cfg();
    if (this.hasData() && ['volume'].includes(key)) return 'Comes from your data';
    if (key === 'autoDoors' && c.layout === 'shared') return 'Every door takes any truck in this layout';
    if ((key === 'stormStart' || key === 'stormHours') && c.weather === 'clear') return 'Pick bad weather first';
    if (key === 'cap' && c.level) return 'Bookings are spread evenly already';
    return '';
  }

  toggle(key, label, text, focus) {
    const on = this.cfg()[key];
    return h(
      'button.switch',
      {
        type: 'button',
        role: 'switch',
        'aria-checked': String(on),
        onclick: () => {
          this.change({ [key]: !this.cfg()[key] }, focus);
          this.draw();
        },
      },
      h('i'),
      h('span', h('b', label), text && h('small', text)),
    );
  }

  // tiles that each change several settings
  choices(list, focus) {
    const c = this.cfg();
    return h(
      'div.tiles.one',
      list.map(([name, text, set]) =>
        h(
          'button.tile',
          {
            type: 'button',
            'aria-pressed': String(Object.entries(set).every(([k, v]) => c[k] === v)),
            onclick: () => {
              this.change(set, focus);
              this.draw();
            },
          },
          h('span', h('b', name), h('small', text)),
        ),
      ),
    );
  }

  tiles(key, list, focus, cls = '') {
    return h(
      `div.tiles${cls}`,
      { role: 'group' },
      list.map(([v, name, text, art]) =>
        h(
          'button.tile',
          {
            type: 'button',
            'aria-pressed': String(this.cfg()[key] === v),
            title: text,
            onclick: () => {
              this.change({ [key]: v }, focus);
              this.draw();
            },
          },
          art,
          h('span', h('b', name), text && h('small', text)),
        ),
      ),
    );
  }

  group(title, ...kids) {
    return h('section.group', h('h3', title), h('div.items', kids));
  }

  /* ---------- the steps ---------- */
  ask() {
    const art = {
      ready: ['driverless', 'gate'],
      free: ['clock', 'person'],
      jam: ['yard', 'person'],
      grow: ['truck', 'truck'],
      route: ['route', 'truck'],
      bad: ['snow', 'alert'],
      best: ['target', 'robot'],
      send: ['truck', 'upload'],
    };
    return h(
      'div.starts.asks',
      h(
        'button.start.worth',
        { type: 'button', onclick: () => this.worth() },
        h('span.art', icon('target', 26), icon('route', 26)),
        h('b', 'Is it worth the money?'),
        h('small', 'What to buy in which year, when it pays back, and what could go wrong. Ready to print.'),
      ),
      Object.entries(QUESTIONS).map(([k, q]) =>
        h(
          `button.start.q-${k}`,
          {
            type: 'button',
            'aria-pressed': String(this.goal.value === k),
            onclick: () => {
              this.goal.set(this.goal.value === k ? null : k);
              this.draw();
            },
          },
          h(
            'span.art',
            art[k].map(n => icon(n, 26)),
          ),
          h('b', q.name),
          h('small', q.text),
        ),
      ),
    );
  }

  start() {
    const c = this.cfg(),
      match = this.match(),
      own = this.hasData(), // then there is a real business, and no need for a made-up one
      same = set => Object.entries(set).every(([k, v]) => c[k] === v),
      art = {
        today: ['person', 'truck'],
        lane: ['driverless', 'route'],
        hub: ['driverless', 'robot'],
        dark: ['robot', 'van'],
        grocer: ['snow', 'person'],
        carrier: ['truck', 'route'],
        terminal: ['truck', 'van'],
      };
    return h(
      own ? 'div.starts' : 'div.starts.from',
      own ? null : h('p', h('b', 'A business with a problem'), 'Made up, to try it with'),
      Object.entries(own ? {} : BUSINESSES).map(([k, x]) =>
        h(
          `button.start.business.${k}`,
          {
            type: 'button',
            'aria-pressed': String(this.story.value === k),
            onclick: () => {
              this.story.set(k);
              this.draw();
            },
          },
          h(
            'span.art',
            art[k].map(n => icon(n, 26)),
          ),
          h('b', x.name),
          h('small', x.text),
        ),
      ),
      own ? null : h('p', h('b', 'Or just a site'), 'Ready-made, or your own'),
      Object.entries(SETUPS).map(([k, x]) =>
        h(
          `button.start.site-${k}`,
          {
            type: 'button',
            'aria-pressed': String(!this.story.value && same(x.set)),
            onclick: () => {
              const freight = this.story.value ? DEFAULTS : {}; // the trucks of a made-up business leave with it
              this.story.set(null);
              this.change({ ...freight, ...x.set }, 'overview');
              this.draw();
            },
          },
          h(
            'span.art',
            art[k].map(n => icon(n, 26)),
          ),
          h('b', x.name),
          h('small', x.text),
        ),
      ),
      h(
        'button.start.own',
        { type: 'button', 'aria-pressed': String(this.hasData()), onclick: this.openData },
        h('span.art', icon('upload', 26)),
        h('b', this.hasData() ? 'Your receiving data' : 'Use your own data'),
        h(
          'small',
          this.hasData()
            ? `Loaded: ${this.hasData()}. Open it to change the day.`
            : 'Upload your receiving file. The page says what it needs.',
        ),
      ),
      match &&
        h(
          'button.start.own.real',
          { type: 'button', 'aria-pressed': String(match.on), onclick: match.open },
          h('span.art', icon('target', 26), icon('check', 26)),
          h('b', 'Your site today'),
          h('small', 'Finds the crews and speeds that fit the times in your file.'),
        ),
    );
  }

  trucks() {
    const c = this.cfg(),
      data = this.hasData(),
      bars = hours =>
        s(
          'svg.bars',
          { viewBox: '0 0 48 20' },
          hours.map((v, i) => s('rect', { x: i * 2, y: 20 - v * 2, width: 1.5, height: v * 2 })),
        ),
      freight = Object.entries(FREIGHT).find(([, f]) => f.set.reefer === c.reefer && f.set.floor === c.floor)?.[0];
    return [
      this.group('How many', this.dial('volume'), this.dial('share')),
      this.group(
        'What they carry',
        h(
          'div.tiles.two',
          Object.entries(FREIGHT).map(([k, f]) =>
            h(
              'button.tile',
              {
                type: 'button',
                'aria-pressed': String(freight === k),
                onclick: () => {
                  this.change(f.set, 'doors');
                  this.draw();
                },
              },
              h('span', h('b', f.name), h('small', f.text)),
            ),
          ),
        ),
        this.dial('reefer'),
        this.dial('floor'),
      ),
      this.group(
        'How a driverless truck hands over',
        this.tiles(
          'avMode',
          [
            ['drop', 'Drops the trailer', 'Gone in under an hour'],
            ['door', 'Waits at the door', 'Leaves with its own trailer'],
          ],
          'yard',
          '.one',
        ),
        this.toggle('aroundClock', 'Arrive day and night', 'Spread over 24 hours', 'overview'),
        this.dial('dropShare'),
      ),
      this.group(
        'When they are booked',
        data
          ? h('p.note', 'Booking times come from your data.')
          : this.tiles(
              'pattern',
              Object.entries(PATTERNS).map(([k, p]) => [k, p.name, null, bars(p.hours)]),
              null,
              '.two',
            ),
      ),
    ];
  }

  drive() {
    const { avPace, avGap, avStop } = DEFAULTS,
      list = [
        ['Like a person', 'As fast and as close as a driver', STYLES.person.set],
        ['Careful', 'Slower, with room to spare', { avPace, avGap, avStop }],
        ['Extra careful', 'Half speed, and long stops for people', STYLES.extra.set],
      ];
    return [
      this.group('How careful they are', this.choices(list, 'yard')),
      this.group('In the yard', this.dial('avPace'), this.dial('avGap')),
      this.group('Around people on foot', this.dial('footfall'), this.dial('avStop')),
      this.group('When a truck gets stuck', this.dial('assist'), this.dial('assistMin')),
      this.group(
        'What this changes',
        h(
          'p.note',
          'Self-driving trucks, yard tractors and vans use these settings. Drivers stop for people too, but not for as long. Truck makers do not publish such numbers, so these are assumptions to try out.',
        ),
      ),
    ];
  }

  link() {
    return [
      this.group(
        'Your fleet',
        h(
          'div.field',
          h('span', 'Colour'),
          h(
            'div.swatches',
            LIVERY.map(x =>
              h('button', {
                type: 'button',
                'aria-label': `Colour ${x}`,
                'aria-pressed': String(this.livery.value === x),
                style: { background: x },
                onclick: () => {
                  this.livery.set(x);
                  this.draw();
                },
              }),
            ),
          ),
        ),
        this.dial('avSpread'),
      ),
      this.group(
        'Plan arrivals together',
        this.toggle(
          'link',
          'Fleet link',
          'Trucks share when they will arrive. If no door is free, the site asks them to come later.',
          'gate',
        ),
      ),
      this.group(
        'What the gate checks',
        this.tiles(
          'security',
          Object.entries(SECURITY).map(([k, x]) => [k, x.name, x.text]),
          'gate',
          '.three',
        ),
      ),
      this.group('How often something is wrong', this.dial('threat'), this.dial('reviewMin')),
    ];
  }

  site() {
    const plan = k =>
      s(
        'svg.plan',
        { viewBox: '0 0 60 40' },
        s('rect', { x: 10, y: 9, width: 40, height: 20, rx: 1.5 }),
        LAYOUTS[k].walls(3, 3).flatMap(([wall, type, n], gi, all) =>
          Array.from({ length: n }, (_, i) => {
            const per = all.filter(g => g[0] === wall).length,
              at = per > 1 ? 14 + gi * 20 + i * 5 : wall === 'E' ? 11 + i * 6 : 30 - (n - 1) * 3 + i * 6;
            return s('rect', {
              class: type,
              ...(wall === 'E' ? { x: 50, y: at, width: 7, height: 4 } : { x: at - 2, y: 29, width: 4, height: 7 }),
            });
          }),
        ),
      );
    return [
      this.group(
        'Door layout',
        this.tiles(
          'layout',
          Object.entries(LAYOUTS).map(([k, l]) => [k, l.name, null, plan(k)]),
          'overview',
          '.two',
        ),
      ),
      this.group(
        'Doors and floor',
        this.dial('doors'),
        this.dial('autoDoors'),
        this.dial('staging'),
        this.dial('outbound'),
      ),
      this.group(
        'Yard',
        this.dial('stalls'),
        this.dial('yardTractors'),
        this.dial('pads'),
        this.toggle('autoYard', 'Self-driving yard tractors', 'Work all 24 hours', 'yard'),
      ),
      this.group(
        'Who connects a trailer when there is no driver',
        this.choices(
          [
            ['A robot arm', 'Behind the cab, day and night', { arm: true }],
            ['A person, on shift', 'At night, trucks wait for it', { arm: false, nightHands: false }],
            ['A person, day and night', 'Short waits, but more staff', { arm: false, nightHands: true }],
          ],
          'yard',
        ),
        handsOff(this.cfg())
          ? this.cfg().arm
            ? null
            : this.dial('yardHands')
          : h(
              'p.note',
              'Right now every trailer that is dropped or moved has a driver with it, so this changes nothing.',
            ),
      ),
      this.group(
        'Gate and bookings',
        this.toggle('autoGate', 'Automated gate', 'Cameras and signed messages, no booth', 'gate'),
        this.dial('cap'),
        this.toggle('level', 'Spread bookings evenly', 'The same number every hour'),
      ),
    ];
  }

  vans() {
    const some = this.cfg().lastMile > 0;
    return [
      this.group(
        'From truck to van',
        this.dial('lastMile'),
        some ? h('p.note', 'The rest goes into storage.') : h('p.note', 'Raise this to open the van side.'),
      ),
      this.group(
        'What delivers it',
        this.tiles(
          'fleet',
          Object.entries(FLEETS).map(([k, f]) => [k, f.name, `${f.text}, ${f.pallets * 40} parcels`]),
          'vans',
          '.one',
        ),
      ),
      this.group(
        'When vans leave',
        this.tiles(
          'waves',
          Object.entries(WAVES).map(([k, w]) => [k, w.name, w.text]),
          'vans',
          '.one',
        ),
      ),
      this.group('Sorting and loading', this.dial('sorters'), this.dial('sortRobots'), this.dial('vanBays')),
    ];
  }

  team() {
    const [plan, starts] = this.crewPlan();
    return [
      this.group('Robots, all 24 hours', this.dial('robots'), this.dial('caseRobots'), this.dial('carts')),
      this.group(
        'People, on shift',
        plan,
        this.dial('lifts'),
        this.dial('shiftHours'),
        this.dial('shiftStart'),
        this.toggle('breaks', 'Breaks', 'Two short ones and a meal every 8 hours'),
        starts,
      ),
      this.group(
        'Who gets the next door',
        this.tiles(
          'policy',
          [
            ['smart', 'Most urgent first', 'Rush loads, then waiting trucks, then cold freight'],
            ['fcfs', 'First come', 'Strictly in order of arrival'],
          ],
          null,
          '.one',
        ),
      ),
    ];
  }

  bad() {
    return [
      this.group(
        'Weather',
        this.tiles(
          'weather',
          Object.entries(WEATHER).map(([k, w]) => [k, w.name, null, icon({ clear: 'sun' }[k] ?? k, 22)]),
          'overview',
          '.two',
        ),
        this.dial('stormStart'),
        this.dial('stormHours'),
      ),
      this.group('Equipment', this.dial('doorsDown'), this.dial('fault'), this.dial('faultMin')),
      this.group('Trucks and freight', this.dial('late'), this.dial('noShow'), this.dial('qc'), this.dial('qcMin')),
      this.reset([
        'weather',
        'stormStart',
        'stormHours',
        'doorsDown',
        'fault',
        'faultMin',
        'late',
        'noShow',
        'qc',
        'qcMin',
      ]),
    ];
  }

  rules() {
    return [
      this.group('Speeds', ...SPEEDS.map(k => this.dial(k))),
      this.group('Limits', ...LIMITS.map(k => this.dial(k))),
      this.reset([...SPEEDS, ...LIMITS]),
    ];
  }

  costs() {
    return [
      this.group(
        'From the prices under "Make the case", spread over the years. Put in your own.',
        ...COSTS.map(k => this.dial(k)),
      ),
      this.reset(COSTS),
    ];
  }

  reset(keys) {
    return h(
      'button.link',
      {
        type: 'button',
        onclick: () => {
          this.change(Object.fromEntries(keys.map(k => [k, DEFAULTS[k]])));
          this.draw();
        },
      },
      'Reset',
    );
  }

  mount(tabs, body) {
    this.tabs = tabs;
    this.body = body;
    this.draw();
  }

  go(step) {
    this.step = step;
    this.draw();
    this.body.scrollTop = 0;
    const v = {
      ask: 'overview',
      start: 'overview',
      trucks: 'gate',
      drive: 'yard',
      link: 'gate',
      site: 'overview',
      vans: 'vans',
      team: 'inside',
      bad: 'overview',
    }[step];
    if (v) this.change({}, v);
  }

  draw() {
    const at = document.activeElement?.id,
      steps = this.steps();
    put(
      this.tabs,
      ...steps.map(([k, name], i) =>
        h(
          'button',
          { type: 'button', role: 'tab', 'aria-selected': String(this.step === k), onclick: () => this.go(k) },
          h('i', String(i + 1)),
          name,
        ),
      ),
    );
    this.parts.clear();
    this.showCrews = null;
    this.body.className = `deck-body groups step-${this.step === 'ask' ? 'start' : this.step}`;
    put(this.body, ...[this[this.step]()].flat());
    if (at) document.getElementById(at)?.focus();
  }
}
