// Answers: each tab takes one question, runs the days it needs and says what it found, with the numbers behind it.
import { CLOSE, LEVERS, TARGETS, changes, findBest } from '../advisor.js';
import { QUESTIONS, STYLES, askBad, askGrowth, askJam, askReady, askRoute, routeTimes } from '../answers.js';
import { average, compareSetups } from '../score.js';
import { SETUPS } from '../config.js';
import { hover, lines, strip } from './charts.js';
import { button, count, h, icon, minutes, put, money, percent, saveFile } from './dom.js';

const ROWS = [
  ['Truck time on site', k => k.all.turn, minutes, 'low'], ['Trucks held past free time', k => k.all.heldPct, percent, 'low'], ['Arrival to empty trailer', k => k.toEmpty, minutes, 'low'], ['From truck to van', k => k.vans.handoff, minutes, 'low'], ['Vans leaving on time', k => k.vans.onTime, percent, 'high'], ['Doors in use', k => k.doorUse, percent], ['Staff hours', k => k.laborHours, count, 'low'],
  ['Cost a day', k => k.cost, money, 'low'], ['Cost per pallet', k => k.costPerPallet, v => (v == null ? '–' : `$${v.toFixed(2)}`), 'low'],
];
const rest = () => new Promise(r => setTimeout(r));

export class Improve {
  constructor({ app, store }) { this.app = app; this.store = store; this.tab = 'ready'; this.targets = { ...TARGETS }; this.allowed = new Set(Object.keys(LEVERS)); this.saved = store.get('saved') ?? []; if (!Array.isArray(this.saved)) this.saved = []; }
  mount(tabs, body) { this.tabs = tabs; this.body = body; }
  show(tab = this.tab) {
    this.tab = tab; this.run = Symbol('run'); put(this.tabs, ...[...Object.entries(QUESTIONS).map(([k, q]) => [k, q.short]), ['compare', 'Compare set-ups'], ['range', 'Day by day']].map(([k, n]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => this.show(k) }, n)));
    put(this.body); this[tab]();
  }
  stop() { this.run = null; }

  /* ---------- questions with one answer ---------- */
  // Runs `work` with a progress bar, then shows the verdict and `more` under it.
  async answer(key, work, more) {
    const run = this.run, bar = h('i'), box = h('div.found', h('h2.asked', QUESTIONS[key].name), h('div.progress', bar), h('p.note', QUESTIONS[key].text)); put(this.body, box); await rest(); let last = performance.now();
    const r = await work({ targets: this.targets, onStep: p => { bar.style.width = `${Math.min(97, (p.done + 1) / p.of * 100)}%`; return this.run === run; }, pause: async () => { if (performance.now() - last > 24) { await rest(); last = performance.now(); } } });
    if (!r || this.run !== run) return; put(this.body, h('div.verdict', h('small', QUESTIONS[key].name), h(`h2.${r.good ? 'good' : 'bad'}`, icon(r.good ? 'check' : 'alert', 26), r.title), h('p', r.text)), ...more(r));
  }
  steps(r, from, unit) {   // what to add, grouped by when
    const cfg = this.app.config(), groups = []; for (const s of r.steps) { const g = groups.at(-1); if (g?.v === s.v) g.list.push(s); else groups.push({ v: s.v, list: [s] }); } const best = r.path.at(-1), add = best && changes(cfg, best.cfg);
    return h('section.todo', h('h3', 'What to change'), groups.length ? h('ol', groups.map(g => h('li', h('b', g.v <= from ? 'Now' : unit(g.v)), h('div', g.list.map(s => h('span', s.text)))))) : h('p.note', 'Nothing. It works as it is.'), r.stuck ? h('p.note', `At ${unit(r.stuck.v)}, ${r.stuck.text}, and no single change fixes it. "Lowest cost" can change several things at a time. If that finds nothing either, it takes a second site.`) : null,
      best && add.length ? h('div.row', button('Use these changes', () => { this.app.apply(Object.fromEntries(add.map(c => [c.key, c.to])), true); this.app.say('Your site now has these changes.'); this.show(); }, { cls: 'primary', ico: 'check' }), button(`Watch ${unit(best.v)}`, () => { this.app.apply(best.cfg, true); this.app.mode('live'); }, { ico: 'play' })) : null);
  }
  ready() {
    const cfg = this.app.config(), days = this.app.days(3); this.answer('ready', o => askReady(days, cfg, o), r => {
      const xs = r.now.map(x => x.v), box = h('div.fill'), cost = h('div.fill'), after = f => xs.map(v => { const p = r.path.find(q => q.v === v); return p ? f(p.k) : null; }), done = r.steps.length > 0; rest().then(() => {
        const draw = (el, f, y, more) => el.isConnected && el.append(lines(el, xs, [{ name: 'Your site now', color: 'var(--warn)', values: r.now.map(x => f(x.k)) }, ...(done ? [{ name: 'With changes', color: 'var(--glow)', values: after(f) }] : [])], { xLabel: v => `${v}%`, yLabel: y, ...more }));
        draw(box, k => k.all.turn, v => String(Math.round(v)), { target: this.targets.turn, targetName: 'Target' }); draw(cost, k => k.cost, money); });
      return [h('div.split-answer', h('section', h('h3', 'Truck time on site, minutes'), box, h('h3', 'Cost a day'), cost, h('p.note', 'Share of driverless trucks, from none to all.')), this.steps(r, r.from, v => `${v}% driverless`))];
    });
  }
  grow() {
    const cfg = this.app.config(), { from, values } = this.app.volumes(); this.answer('grow', o => askGrowth(v => this.app.days(3, v), cfg, { values, from, ...o }), r => {
      const xs = values, box = h('div.fill'), cost = h('div.fill'), high = this.targets.turn * 2.5, now = f => xs.map(v => { const p = r.now.find(q => q.v === v); return p && p.k.all.turn < high ? f(p.k) : null; }), after = f => xs.map(v => { const p = r.path.find(q => q.v === v); return p ? f(p.k) : null; }); rest().then(() => {
        const draw = (el, f, y, more) => el.isConnected && el.append(lines(el, xs, [{ name: 'Your site now', color: 'var(--warn)', values: now(f) }, ...(r.steps.length ? [{ name: 'With changes', color: 'var(--glow)', values: after(f) }] : [])], { yLabel: y, ...more }));
        draw(box, k => k.all.turn, v => String(Math.round(v)), { target: this.targets.turn, targetName: 'Target' }); draw(cost, k => k.costPerPallet, v => `$${v.toFixed(0)}`); });
      return [h('div.split-answer', h('section', h('h3', 'Truck time on site, minutes'), box, h('h3', 'Cost per pallet'), cost, h('p.note', 'Trucks a day. The yellow line stops where the site no longer keeps up.')), this.steps(r, from, v => `${v} ${v === 1 ? 'truck' : 'trucks'} a day`))];
    });
  }
  jam() {
    const cfg = this.app.config(), { from, values } = this.app.volumes(), few = values.filter((_, i) => i % 2 === 0); this.answer('jam', o => askJam((v, n) => this.app.days(n, v), cfg, { values: few, from, ...o }), r => {
      const box = h('div.fill'), high = Math.max(240, r.at.yours.all.turn * 2.5), rows = [['Truck time on site', k => k.all.turn, minutes], ['Waiting for a clear path, all trucks', k => k.care.room, minutes], ['Stops for people on foot', k => k.care.stops, count], ['Standing still for them, all trucks', k => k.care.stopped, minutes], ['Longest line at the gate', k => k.care.queue, v => `${v.toFixed(1)} trucks`], ['Vans leaving on time', k => k.vans.onTime, percent]], tone = { person: 'var(--driver)', yours: 'var(--glow)', extra: 'var(--violet)' };
      rest().then(() => box.isConnected && box.append(lines(box, few, Object.entries(STYLES).map(([k, s]) => ({ name: s.name, color: tone[k], values: r.curves[k].map(v => (v < high ? v : null)) })), { yLabel: v => String(Math.round(v)), target: this.targets.turn, targetName: 'Target' })));
      return [r.assumed ? h('p.note', 'Your site has no driverless trucks yet, so this answer uses half of them.') : null, h('div.split-answer', h('section', h('h3', 'Truck time on site by trucks a day, minutes'), box, h('p.note', 'If the lines stay together, careful driving is not what limits the site.')),
        h('section', h('h3', `An average day with ${from} ${from === 1 ? 'truck' : 'trucks'}`), h('div.tablebox', h('table.compare.small', h('thead', h('tr', h('th'), Object.values(STYLES).map(s => h('th', s.name)))), h('tbody', rows.map(([name, f, show]) => h('tr', h('th', name), Object.keys(STYLES).map(k => h(`td${k === 'yours' ? '.mine' : ''}`, h('b', f(r.at[k]) == null ? '–' : show(f(r.at[k])))))))))), h('div.row', button('Change how careful they are', () => { this.app.mode('setup'); this.app.step('drive'); }, { ico: 'tune' }), button('See it on the yard', () => this.app.traffic(), { ico: 'heat' }))))].filter(Boolean);
    });
  }
  async route() {
    const run = this.run, loads = this.app.volumes().from, head = h('div.verdict'), rows = h('div.convoys'), a = h('div.fill'), b = h('div.fill'), dials = h('section', h('h3', 'The route'), ['routeMiles', 'routeSpeed', 'uptime'].map(k => this.app.dial(k)), h('p.note', 'Trucks bring a load here and drive back, and both ends take as long as this site. Each truck with a driver has one driver, who may drive 11 hours a day within 14 hours of starting work. The weekly limit is left out.')); put(this.body, h('h2.asked', QUESTIONS.route.name)); await rest();
    const times = await routeTimes(this.app.days(4), this.app.config(), { pause: rest, onStep: () => this.run === run }); if (!times || this.run !== run) return;
    const draw = () => {
      const cfg = this.app.config(), r = askRoute(times, cfg, loads); put(head, h('small', QUESTIONS.route.name), h(`h2.${r.good ? 'good' : 'bad'}`, icon(r.good ? 'check' : 'alert', 26), r.title), h('p', r.text));
      put(rows, [['av', 'Driverless, at your site', r.av, 'driverless'], ['driver', 'With a driver, at a conventional site', r.driver, 'truck']].map(([k, name, n, ico]) => h(`div.${k}`, h('div', h('b', String(n)), h('span', `${name}, ${minutes(times[k])} per visit`)), h('p', { 'aria-hidden': 'true' }, Array.from({ length: Math.min(n, 120) }, () => icon(ico, 24))))));
      const miles = Array.from({ length: 11 }, (_, i) => 100 + i * 50), hours = Array.from({ length: 9 }, (_, i) => i * 30), pair = more => [{ name: 'With a driver', color: 'var(--driver)', values: more('driver') }, { name: 'Driverless', color: 'var(--glow)', values: more('av') }]; for (const [el, xs, list, x] of [[a, miles, pair(k => miles.map(v => r.need(k, { miles: v }))), v => `${v}`], [b, hours, [{ name: 'Driverless', color: 'var(--glow)', values: hours.map(v => r.need('av', { site: v })) }], v => (v % 60 ? `${v / 60}` : `${v / 60} h`)]]) { put(el); el.append(lines(el, xs, list, { xLabel: x, yLabel: v => String(Math.round(v)) })); }
    };
    put(this.body, head, rows, h('div.split-answer.thirds', h('section', h('h3', 'Trucks needed, by miles one way'), a), h('section', h('h3', 'Trucks needed, by time at each end'), b), dials)); await rest(); draw(); for (const e of ['input', 'click']) dials.addEventListener(e, () => { if (this.run === run) draw(); });
  }
  bad() {
    const cfg = this.app.config(), days = this.app.days(4); this.answer('bad', o => askBad(days, cfg, o), r => {
      const row = (name, text, k, broke, act) => h('tr', h('th', h('b', name), h('small', text)), h('td', h('b', minutes(k.all.turn))), h('td', h('b', percent(k.all.heldPct))), cfg.lastMile ? h('td', h('b', minutes(k.vans.handoff))) : null, h('td', h('b', money(k.cost))), h(`td.${broke ? 'no' : 'yes'}`, broke ? `${broke.text[0].toUpperCase()}${broke.text.slice(1)}` : 'Meets every target'), h('td', act));
      return [h('div.tablebox', h('table.compare.small.trouble', h('thead', h('tr', ['', 'Time on site', 'Held', cfg.lastMile ? 'Truck to van' : null, 'Cost', 'Result', ''].filter(x => x != null).map(x => h('th', x)))), h('tbody', row('Normal day', 'Nothing goes wrong', r.normal, null, null), r.rows.map(x => row(x.name, x.text, x.k, x.by < CLOSE ? null : x.broke, button('Watch', () => this.app.watch(x), { ico: 'play', cls: 'small' })))))), h('p.note', 'Averages of four days. Watching a bad day changes your set-up. Press Reset in "When it goes wrong" to undo it.')];
    });
  }

  /* ---------- the best set-up ---------- */
  best() {
    const goal = (key, name, list, show) => h('label.pickone', h('span', name), h('select', { onchange: e => { this.targets[key] = +e.target.value; } }, list.map(v => h('option', { value: String(v), selected: this.targets[key] === v }, show(v)))));
    const chips = h('div.chips'), draw = () => put(chips, ...Object.entries(LEVERS).map(([k, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(this.allowed.has(k)), onclick: () => { this.allowed.has(k) ? this.allowed.size > 1 && this.allowed.delete(k) : this.allowed.add(k); draw(); } }, l.name))); draw();
    const out = h('div.found'), go = button('Search again', () => this.search(out, go), { cls: 'primary', ico: 'target' });
    put(this.body, h('div.finder', h('div.ask', h('h3', 'What must be true'), h('div.goals', goal('turn', 'Trucks leave within', [45, 60, 90, 120, 150, 180], minutes), goal('held', 'Held past free time, at most', [0, 5, 10, 20, 30], v => `${v}% of trucks`), goal('empty', 'Trailers are empty within', [60, 90, 120, 180, 240, 360], minutes), this.app.config().lastMile ? goal('handoff', 'Freight is on a van within', [120, 150, 180, 240, 360, 480, 720, 1080], minutes) : null, this.app.config().lastMile ? goal('vans', 'Vans leaving on time, at least', [50, 70, 80, 90, 95], v => `${v}%`) : null), h('h3', 'What may change'), chips, h('p.note', 'Everything else stays as you set it: trucks, freight, layout, speeds and costs.'), go), out));
    this.search(out, go);
  }
  async search(out, go) {
    const run = this.run = Symbol('run'), cfg = this.app.config(), days = this.app.days(3), text = h('p.note', 'Starting…'), bar = h('i'); go.disabled = true; put(out, h('h2.asked', QUESTIONS.best.name), h('div.progress', bar), text); let last = performance.now();
    const r = await findBest(days, cfg, { targets: this.targets, allowed: [...this.allowed], pause: async () => { if (performance.now() - last > 24) { await rest(); last = performance.now(); } }, onStep: p => { text.textContent = `${p.tried} set-ups tried`; bar.style.width = `${Math.min(96, (p.start + 0.5) / p.starts * 100)}%`; return this.run === run; } });
    go.disabled = false; if (r.stopped) return; const a = r.now.k, b = r.best.k, line = (name, f, show) => h('div.versus', h('span', name), h('b', show(f(a))), h('i', '→'), h('b', show(f(b))));
    const less = a.cost - b.cost, met = r.now.miss < 0.002;
    put(out, h('div.verdict', h('small', QUESTIONS.best.name), h(`h2.${r.met ? 'good' : 'bad'}`, icon(r.met ? 'check' : 'alert', 26), !r.met ? 'Nothing meets every target' : r.changes.length ? `For ${money(b.cost)} a day` : 'The way it runs now'), h('p', `${!r.met ? 'This one comes closest. Ease a target or let more things change.' : !r.changes.length ? `Nothing cheaper meets every target. It costs ${money(b.cost)} a day.` : less > 0 ? `That is ${money(less)} a day less than now${met ? '' : ', and it meets every target'}.` : `That is ${money(-less)} a day more than now, but now it misses a target.`} ${count(r.tried)} set-ups were tried on ${days.length} days.`)),
      h('div.result', h('div', line('Truck time on site', k => k.all.turn, minutes), line('Held past free time', k => k.all.heldPct, percent), line('Arrival to empty trailer', k => k.toEmpty, minutes), ...(cfg.lastMile ? [line('From truck to van', k => k.vans.handoff, minutes), line('Vans leaving on time', k => k.vans.onTime, percent)] : []), line('Cost a day', k => k.cost, money)), r.changes.length ? h('ol', r.changes.map(c => h('li', c.text))) : null),
      r.changes.length ? h('div.row', button('Use this set-up', () => { this.app.apply(r.best.cfg, true); this.app.say('Your site now has these changes.'); this.show(); }, { cls: 'primary', ico: 'check' }), button('Watch it run', () => { this.app.apply(r.best.cfg, true); this.app.mode('live'); }, { ico: 'play' })) : null);
  }

  /* ---------- side by side ---------- */
  compare() {
    const run = this.run, box = h('div.wait', 'Running each set-up on ten days…'); put(this.body, box);
    rest().then(rest).then(() => {
      if (this.run !== run) return; const cfg = this.app.config(), days = this.app.days(10), list = compareSetups(days, cfg); for (const [i, x] of this.saved.entries()) list.push({ key: `s${i}`, name: x.name, saved: i, k: average(days, { ...cfg, ...x.cfg }) });
      const head = h('tr', h('th'), list.map(x => h(`th${x.key === 'yours' ? '.mine' : ''}`, x.name, x.saved != null ? button('', () => { this.saved.splice(x.saved, 1); this.store.set('saved', this.saved); this.compare(); }, { ico: 'close', cls: 'ghost small', title: `Remove ${x.name}` }) : x.key === 'yours' ? null : button('Use', () => { this.app.apply(SETUPS[x.key].set, true); this.show('compare'); }, { cls: 'small' }))));
      const rows = ROWS.map(([name, f, show, better]) => { const v = list.map(x => f(x.k)), known = v.filter(x => x != null), best = !better || !known.length ? null : better === 'low' ? Math.min(...known) : Math.max(...known), top = Math.max(...v.filter(x => x != null), 1e-9); return h('tr', h('th', name), v.map((x, i) => h(`td${list[i].key === 'yours' ? '.mine' : ''}${best != null && x != null && Math.abs(x - best) <= Math.abs(best) * 0.001 ? '.best' : ''}`, h('b', show(x)), h('i', { style: { width: `${(x ?? 0) / top * 100}%` } })))); });
      put(this.body, h('div.tablebox', h('table.compare', h('thead', head), h('tbody', rows, h('tr', h('th', 'Keeps up'), list.map(x => h(`td${x.key === 'yours' ? '.mine' : ''}`, x.k.finished ? 'Yes' : 'No')))))), h('div.row', button('Save your set-up here', () => { this.saved = [...this.saved, { name: `Saved ${this.saved.length + 1}`, cfg }].slice(-4); this.store.set('saved', this.saved); this.compare(); }, { ico: 'check' }), button('Download as CSV', () => saveFile('handoff-comparison.csv', [['', ...list.map(x => x.name)], ...ROWS.map(([n, f]) => [n, ...list.map(x => f(x.k)?.toFixed(2) ?? '')])].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv'), { ico: 'down' }), h('span.note', 'Average of ten days with the same trucks. Best value in each row is marked.')));
    });
  }

  /* ---------- many days ---------- */
  range() {
    const run = this.run; put(this.body, h('div.wait', 'Running forty days…'));
    rest().then(rest).then(() => {
      if (this.run !== run) return; const days = this.app.days(40), k = average(days, this.app.config()), pick = f => k.runs.map(f).filter(v => v != null), rows = [['Truck time on site', x => x.all.turn, minutes, 120], ['Trucks held past free time', x => x.all.heldPct, percent, 10], ['Arrival to empty trailer', x => x.toEmpty, minutes, 240], ['From truck to van', x => (x.vans.planned ? x.vans.handoff : null), minutes, 240], ['Longest wait for one trailer', x => x.toEmptyMax, minutes], ['Cost a day', x => x.cost, money]];
      const kept = k.runs.filter(x => (x.all.turn ?? 0) <= 120 && (x.all.heldPct ?? 0) <= 10 && (x.toEmpty ?? 0) <= 240 && (x.vans.handoff ?? 0) <= 240 && x.finished).length;
      put(this.body, h('div.headline', h('b', `${kept} of ${days.length}`), h('span', 'days meet every target. Each dot is one simulated day, and the band holds nine days out of ten.')), h('div.ranges', rows.filter(r => pick(r[1]).length).map(([name, f, show, target]) => { const v = pick(f), m = v.reduce((a, b) => a + b, 0) / (v.length || 1); return h('div', h('div', h('b', name), h('span', `${show(m)} on average`)), v.length ? hover(strip(v, { target, format: show }), [name, target != null ? `Dashed line: target ${show(target)}` : 'No target']) : null); })));
    });
  }
}
