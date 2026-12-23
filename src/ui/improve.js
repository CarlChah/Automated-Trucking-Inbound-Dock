// Compare and improve: the cheapest dock that meets the targets, the set-ups side by side, the driverless share, and how much days differ.
import { LEVERS, TARGETS, findBest } from '../advisor.js';
import { average, compareSetups, sweepShare } from '../score.js';
import { SETUPS } from '../config.js';
import { hover, lines, strip } from './charts.js';
import { button, count, h, minutes, put, money, percent, saveFile } from './dom.js';

const ROWS = [
  ['Truck time on site', k => k.all.turn, minutes, 'low'], ['Trucks held past free time', k => k.all.heldPct, percent, 'low'], ['Arrival to empty trailer', k => k.toEmpty, minutes, 'low'], ['From truck to van', k => k.vans.handoff, minutes, 'low'], ['Vans leaving on time', k => k.vans.onTime, percent, 'high'], ['Doors in use', k => k.doorUse, percent], ['Staff hours', k => k.laborHours, count, 'low'],
  ['Cost a day', k => k.cost, money, 'low'], ['Cost per pallet', k => k.costPerPallet, v => (v == null ? '–' : `$${v.toFixed(2)}`), 'low'],
];
const rest = () => new Promise(r => setTimeout(r));

export class Improve {
  constructor({ app, store }) { this.app = app; this.store = store; this.tab = 'best'; this.targets = { ...TARGETS }; this.allowed = new Set(Object.keys(LEVERS)); this.saved = store.get('saved') ?? []; if (!Array.isArray(this.saved)) this.saved = []; }
  mount(tabs, body) { this.tabs = tabs; this.body = body; }
  show(tab = this.tab) {
    this.tab = tab; this.run = Symbol('run'); put(this.tabs, ...[['best', 'Find the best set-up'], ['compare', 'Compare set-ups'], ['share', 'How many driverless trucks'], ['range', 'Good days and bad days']].map(([k, n]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => this.show(k) }, n)));
    put(this.body); this[tab]();
  }
  stop() { this.run = null; }

  /* ---------- the best set-up ---------- */
  best() {
    const goal = (key, name, list, show) => h('label.pickone', h('span', name), h('select', { onchange: e => { this.targets[key] = +e.target.value; } }, list.map(v => h('option', { value: String(v), selected: this.targets[key] === v }, show(v)))));
    const chips = h('div.chips'), draw = () => put(chips, ...Object.entries(LEVERS).map(([k, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(this.allowed.has(k)), onclick: () => { this.allowed.has(k) ? this.allowed.size > 1 && this.allowed.delete(k) : this.allowed.add(k); draw(); } }, l.name))); draw();
    const out = h('div.found'), go = button('Find it', () => this.search(out, go), { cls: 'primary', ico: 'target' });
    put(this.body, h('div.finder', h('div.ask', h('h3', 'What must be true'), h('div.goals', goal('turn', 'Trucks leave within', [45, 60, 90, 120, 150, 180], minutes), goal('held', 'Held past free time, at most', [0, 5, 10, 20, 30], v => `${v}% of trucks`), goal('empty', 'Trailers are empty within', [60, 90, 120, 180, 240, 360], minutes), this.app.config().lastMile ? goal('handoff', 'Freight is on a van within', [120, 150, 180, 240, 360, 480, 720, 1080], minutes) : null, this.app.config().lastMile ? goal('vans', 'Vans leaving on time, at least', [50, 70, 80, 90, 95], v => `${v}%`) : null), h('h3', 'What may change'), chips, h('p.note', 'Everything else stays as you set it: trucks, freight, layout, speeds and costs.'), go), out));
    put(out, h('p.note', 'The search tries hundreds of set-ups on typical days and keeps the cheapest one that meets your targets.'));
  }
  async search(out, go) {
    const run = this.run = Symbol('run'), cfg = this.app.config(), days = this.app.days(3), text = h('p.note', 'Starting…'), bar = h('i'); go.disabled = true; put(out, h('div.progress', bar), text); let last = performance.now();
    const r = await findBest(days, cfg, { targets: this.targets, allowed: [...this.allowed], pause: async () => { if (performance.now() - last > 24) { await rest(); last = performance.now(); } }, onStep: p => { text.textContent = `${p.tried} set-ups tried`; bar.style.width = `${Math.min(96, (p.start + 0.5) / p.starts * 100)}%`; return this.run === run; } });
    go.disabled = false; if (r.stopped) return; const a = r.now.k, b = r.best.k, line = (name, f, show) => h('div.versus', h('span', name), h('b', show(f(a))), h('i', '→'), h('b', show(f(b))));
    put(out, h('h3', r.changes.length ? (r.met ? 'The cheapest set-up that meets every target' : 'No set-up meets every target. This one comes closest') : 'Your set-up is already the best one found'), h('p.note', `${r.tried} set-ups tried on ${days.length} days.`),
      h('div.result', h('div', line('Truck time on site', k => k.all.turn, minutes), line('Held past free time', k => k.all.heldPct, percent), line('Arrival to empty trailer', k => k.toEmpty, minutes), ...(cfg.lastMile ? [line('From truck to van', k => k.vans.handoff, minutes), line('Vans leaving on time', k => k.vans.onTime, percent)] : []), line('Cost a day', k => k.cost, money)), r.changes.length ? h('ol', r.changes.map(c => h('li', c.text))) : null),
      r.changes.length ? h('div.row', button('Use this set-up', () => { this.app.apply(r.best.cfg, true); }, { cls: 'primary', ico: 'check' }), button('Watch it run', () => { this.app.apply(r.best.cfg, true); this.app.mode('live'); }, { ico: 'play' })) : null);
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

  /* ---------- driverless share ---------- */
  share() {
    const run = this.run; put(this.body, h('div.wait', 'Running eleven shares on five days…'));
    rest().then(rest).then(() => {
      if (this.run !== run) return; const cfg = this.app.config(), r = sweepShare(this.app.days(5), cfg), mark = Math.round(cfg.share / 10), left = h('div.fill'), right = h('div.fill'), color = { drop: 'var(--av)', door: 'var(--violet)' };
      put(this.body, h('div.two-charts', h('section', h('h3', 'Truck time on site, minutes'), left), h('section', h('h3', 'Cost a day'), right)), h('p.note', `Share of driverless trucks, from none to all, with the rest of your set-up unchanged. The dashed line is your setting, ${cfg.share}%.`));
      const draw = (box, f, y, more) => box.append(lines(box, r.shares, [{ name: 'Drop the trailer', color: color.drop, values: r.drop.map(f) }, { name: 'Wait at a door', color: color.door, values: r.door.map(f) }], { xLabel: v => `${v}%`, yLabel: y, mark, ...more })); draw(left, k => k.all.turn, v => String(Math.round(v)), { target: 120, targetName: '2 h target' }); draw(right, k => k.cost, money, {});
    });
  }

  /* ---------- many days ---------- */
  range() {
    const run = this.run; put(this.body, h('div.wait', 'Running forty days…'));
    rest().then(rest).then(() => {
      if (this.run !== run) return; const days = this.app.days(40), k = average(days, this.app.config()), pick = f => k.runs.map(f).filter(v => v != null), rows = [['Truck time on site', x => x.all.turn, minutes, 120], ['Trucks held past free time', x => x.all.heldPct, percent, 10], ['Arrival to empty trailer', x => x.toEmpty, minutes, 240], ['From truck to van', x => x.vans.handoff, minutes, 240], ['Longest wait for one trailer', x => x.toEmptyMax, minutes], ['Cost a day', x => x.cost, money]];
      const kept = k.runs.filter(x => (x.all.turn ?? 0) <= 120 && (x.all.heldPct ?? 0) <= 10 && (x.toEmpty ?? 0) <= 240 && (x.vans.handoff ?? 0) <= 240 && x.finished).length;
      put(this.body, h('div.headline', h('b', `${kept} of ${days.length}`), h('span', 'days meet every target. Each dot is one simulated day, and the band holds nine days out of ten.')), h('div.ranges', rows.map(([name, f, show, target]) => { const v = pick(f), m = v.reduce((a, b) => a + b, 0) / (v.length || 1); return h('div', h('div', h('b', name), h('span', `${show(m)} on average`)), v.length ? hover(strip(v, { target, format: show }), [name, target != null ? `Dashed line: target ${show(target)}` : 'No target']) : null); })));
    });
  }
}
