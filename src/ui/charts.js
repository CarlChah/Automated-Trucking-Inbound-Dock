// Small SVG charts. They stretch to their box, and every mark explains itself on hover.
import { h, minutes, s } from './dom.js';

const tip = () => document.getElementById('tip');
export function hover(el, text) {
  const show = e => {
    e.stopPropagation();
    const t = tip(),
      lines = [].concat(typeof text === 'function' ? text() : text);
    t.replaceChildren(...lines.map((x, i) => h(i ? 'span' : 'b', x)));
    t.hidden = false;
    const r = e.touches?.[0] ?? e,
      w = t.offsetWidth;
    t.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, r.clientX + 12))}px`;
    t.style.top = `${r.clientY > innerHeight - 90 ? r.clientY - t.offsetHeight - 12 : r.clientY + 14}px`;
  };
  el.addEventListener('pointermove', show);
  el.addEventListener('pointerleave', () => {
    tip().hidden = true;
  });
  return el;
}

const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m) % 60).padStart(2, '0')}`;
// the next round step for an axis
const tidy = v => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].find(k => k * p >= v - 1e-9) * p;
};
export const frame = (box, minH = 90) => ({ W: Math.max(240, box.clientWidth), H: Math.max(minH, box.clientHeight) });
const hourMarks = (x, y, end, every) => {
  const out = [];
  for (let m = 0; m <= end; m += every)
    out.push(s('text.axis', { x: x(m), y, 'text-anchor': m === 0 ? 'start' : m >= end ? 'end' : 'middle' }, clock(m)));
  return out;
};

export function spark(values, { color = 'var(--ink2)', target } = {}) {
  // values: numbers or null
  const W = 100,
    H = 26,
    seen = values.filter(v => v != null);
  if (seen.length < 2) return s('svg.spark', { viewBox: `0 0 ${W} ${H}` });
  const lo = Math.min(...seen, target ?? Infinity),
    hi = Math.max(...seen, target ?? -Infinity),
    y = v => H - 3 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * (H - 6),
    n = values.length - 1;
  let d = '',
    on = false;
  values.forEach((v, i) => {
    if (v == null) {
      on = false;
      return;
    }
    d += `${on ? 'L' : 'M'}${((i / n) * W).toFixed(1)} ${y(v).toFixed(1)}`;
    on = true;
  });
  return s(
    'svg.spark',
    { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' },
    target != null && s('line.goal', { x1: 0, x2: W, y1: y(target), y2: y(target) }),
    s('path', { d, stroke: color }),
  );
}

// One row per door. visits: [{ t0, start, end, t1, u }]
export function doorPlan(box, doors, now, end, onPick) {
  const { W, H } = frame(box),
    L = 30,
    B = 16,
    row = (H - B) / doors.length,
    bar = Math.min(18, Math.max(5, row - 3)),
    x = m => L + (Math.max(0, Math.min(end, m)) / end) * (W - L - 6),
    g = [];
  for (let m = 0; m <= end; m += 120) g.push(s('line.grid', { x1: x(m), x2: x(m), y1: 0, y2: H - B }));
  doors.forEach((d, i) => {
    const y = i * row + (row - bar) / 2;
    g.push(s('text.axis', { x: 0, y: y + bar / 2 + 3.5 }, d.id));
    for (const v of d.visits) {
      const e = v.t1 ?? now;
      if (e < 0 || v.t0 > end) continue;
      const color = v.u.driverless ? 'var(--av)' : 'var(--driver)',
        part = (a, b, cls, style) =>
          b > a && s(`rect.${cls}`, { x: x(a), y, width: Math.max(1, x(b) - x(a) - 0.8), height: bar, rx: 2.5, style });
      const out = v.load ? Math.min(v.load[1], now) - v.load[0] : 0,
        s0 = v.start ?? e,
        e0 = v.end ?? (v.start == null ? e : now),
        group = s(
          'g.pick',
          { onclick: () => onPick(v.u) },
          part(v.t0, s0, 'idle'),
          v.start != null && part(v.start, e0, 'work', { fill: color }),
          part(e0, e, 'idle'),
          v.load && part(v.load[0], Math.min(v.load[1], now), 'work', { fill: 'var(--yard)' }),
        );
      hover(group, () =>
        [
          `${v.u.id} at ${d.id}`,
          `${clock(Math.max(0, v.t0))} to ${v.t1 == null ? 'now' : clock(v.t1)}`,
          v.start == null
            ? 'Waiting to be unloaded'
            : `Unloading ${Math.round(e0 - v.start)} min, waiting ${Math.round(s0 - v.t0 + e - e0 - out)} min`,
          v.load && `Loading ${Math.round(out)} min for the way out`,
        ].filter(Boolean),
      );
      g.push(group);
    }
    if (d.down > now)
      g.push(s('rect.out', { x: x(now), y, width: Math.max(2, x(d.down) - x(now)), height: bar, rx: 2.5 }));
  });
  if (now >= 0 && now <= end) g.push(s('line.now', { x1: x(now), x2: x(now), y1: 0, y2: H - B }));
  g.push(...hourMarks(x, H - 3, end, W < 560 ? 360 : 180));
  return s(
    'svg.chart',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'What each door did through the day' },
    g,
  );
}

// Pallets arriving in each hour as bars, and what the team can unload in that hour as a line.
export function hourLoad(box, arriving, able, now) {
  const { W, H } = frame(box),
    L = 30,
    B = 16,
    T = 6,
    top = Math.max(10, ...arriving, ...able) * 1.08,
    bw = (W - L) / 24,
    y = v => T + (1 - v / top) * (H - B - T),
    g = [];
  for (const v of [0, Math.round(top / 2 / 10) * 10, Math.round(top / 10) * 10 - 10])
    if (v >= 0)
      g.push(
        s('line.grid', { x1: L, x2: W, y1: y(v), y2: y(v) }),
        s('text.axis', { x: L - 5, y: y(v) + 3.5, 'text-anchor': 'end' }, v),
      );
  arriving.forEach((v, i) =>
    g.push(
      hover(
        s(
          'g',
          s('rect', { x: L + i * bw, y: 0, width: bw, height: H - B, fill: 'transparent' }),
          s('rect.load', {
            x: L + i * bw + 1.5,
            y: y(v),
            width: Math.max(1, bw - 3),
            height: Math.max(0, y(0) - y(v)),
            rx: 2.5,
            class: `load${v > able[i] ? ' over' : ''}${now >= (i + 1) * 60 ? ' past' : ''}`,
          }),
        ),
        [
          `${clock(i * 60)} to ${clock(i * 60 + 60)}`,
          `${Math.round(v)} pallets arrive`,
          `${Math.round(able[i])} can be unloaded`,
        ],
      ),
    ),
  );
  g.push(
    s('path.able', { d: able.map((v, i) => `${i ? 'L' : 'M'}${L + i * bw} ${y(v)}H${L + (i + 1) * bw}`).join('') }),
  );
  if (now >= 0 && now <= 1440)
    g.push(s('line.now', { x1: L + (now / 60) * bw, x2: L + (now / 60) * bw, y1: 0, y2: H - B }));
  g.push(...hourMarks(m => L + (m / 60) * bw, H - 3, 1440, W < 420 ? 360 : 180));
  return s(
    'svg.chart',
    {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      role: 'img',
      'aria-label': 'Pallets arriving each hour against what the team can unload',
    },
    g,
  );
}

// Trucks booked in each hour, before and after some of them get another time.
// from, hours: when the crews are there. cap: the most trucks in an hour, or 0.
export function bookings(box, before, after, { cap, from, hours }) {
  const { W, H } = frame(box, 170),
    L = 30,
    B = 18,
    T = 18,
    top = Math.max(2, cap, ...before, ...after) * 1.12,
    every = top > 9 ? 4 : top > 4.5 ? 2 : 1,
    bw = (W - L) / 24,
    y = v => T + (1 - v / top) * (H - B - T),
    bar = (kind, i, a, b) =>
      b - a > 0.01
        ? s(`rect.${kind}`, { x: L + i * bw + 2, y: y(b), width: Math.max(1, bw - 4), height: y(a) - y(b), rx: 2 })
        : null,
    show = v => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1)),
    g = [];
  if (hours < 24)
    for (const [a, b] of from + hours > 24
      ? [
          [from, 24],
          [0, from + hours - 24],
        ]
      : [[from, from + hours]])
      g.push(s('rect.manned', { x: L + a * bw, y: T, width: (b - a) * bw, height: H - B - T }));
  for (let v = 0; v <= top; v += every)
    g.push(
      s('line.grid', { x1: L, x2: W, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 6, y: y(v) + 3.5, 'text-anchor': 'end' }, v),
    );
  if (hours < 24) g.push(s('text.axis', { x: L + from * bw + 5, y: T - 6 }, 'People at work'));
  before.forEach((was, i) => {
    const is = after[i],
      stay = Math.min(was, is);
    g.push(
      hover(
        s(
          'g',
          s('rect', { x: L + i * bw, y: T, width: bw, height: H - B - T, fill: 'transparent' }),
          bar('stay', i, 0, stay),
          bar('away', i, stay, was),
          bar('here', i, stay, is),
        ),
        [
          `${clock(i * 60)} to ${clock(i * 60 + 60)}`,
          Math.abs(was - is) > 0.01 ? `${show(was)} trucks booked, then ${show(is)}` : `${show(was)} trucks booked`,
        ],
      ),
    );
  });
  if (cap)
    g.push(
      s('line.goal', { x1: L, x2: W, y1: y(cap), y2: y(cap) }),
      s('text.axis', { x: W - 4, y: y(cap) - 5, 'text-anchor': 'end' }, `At most ${cap}`),
    );
  g.push(...hourMarks(m => L + (m / 60) * bw, H - 3, 1440, W < 420 ? 360 : 180));
  return s(
    'svg.chart.bookings',
    {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      role: 'img',
      'aria-label': 'Trucks booked in each hour, before and after',
    },
    g,
  );
}

// Every truck of one day as a block in the hour it is booked. The fuller the block, the likelier it stays too long.
// span: [first, last] hour. mark: ids that get a ring.
export function dayDots(box, trucks, [first, last], mark, tries) {
  const { W } = frame(box),
    list = Array.from({ length: last - first + 1 }, (_, i) =>
      trucks.filter(t => Math.floor(t.appt / 60) === first + i).sort((a, b) => b.chance - a.chance),
    ),
    rows = Math.max(3, ...list.map(l => l.length)),
    B = 18,
    step = Math.min(20, 150 / rows),
    high = step - 4,
    H = rows * step + B + 4,
    wide = W / list.length,
    w = Math.min(54, wide - 6),
    every = Math.ceil(44 / wide);
  return s(
    'svg.chart.daydots',
    {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      role: 'img',
      'aria-label': 'Every truck in the hour it is booked',
    },
    s('line.grid', { x1: 0, x2: W, y1: H - B, y2: H - B }),
    list.map((l, i) => [
      i % every === 0
        ? s(
            'text.axis',
            { x: Math.max(19, Math.min(W - 19, (i + 0.5) * wide)), y: H - 3, 'text-anchor': 'middle' },
            clock((first + i) * 60),
          )
        : null,
      l.map((t, k) => {
        const x = i * wide + (wide - w) / 2,
          y = H - B - 3 - (k + 1) * step + 4,
          kind = t.chance >= 0.6 ? 'stays' : t.chance >= 0.25 ? 'either' : 'leaves';
        return hover(
          s(
            `g.${kind}${mark.has(t.id) ? '.mark' : ''}`,
            s('rect.case', { x, y, width: w, height: high, rx: 3 }),
            t.chance ? s('rect.part', { x, y, width: Math.max(4, w * t.chance), height: high, rx: 3 }) : null,
          ),
          [
            [t.id, t.carrier].filter(Boolean).join(', '),
            `Booked at ${clock(t.appt)}`,
            t.chance ? `Too long in ${Math.round(t.chance * tries)} of ${tries} tries` : 'In time in every try',
            t.stay == null ? 'It never came' : `${minutes(t.stay)} on site on average`,
          ],
        );
      }),
    ]),
  );
}

// Crews at work in each hour, before (a line) and after (bars). The hours line up with the bookings above it.
export function crewDay(box, before, after) {
  const { W } = frame(box),
    H = 84,
    L = 30,
    B = 18,
    T = 8,
    top = Math.max(2, ...before, ...after) * 1.12,
    bw = (W - L) / 24,
    y = v => T + (1 - v / top) * (H - B - T);
  return s(
    'svg.chart.crewday',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': 'Crews at work in each hour' },
    [0, Math.max(...after)].map(v => [
      s('line.grid', { x1: L, x2: W, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 6, y: y(v) + 3.5, 'text-anchor': 'end' }, v),
    ]),
    after.map((n, i) =>
      hover(
        s(
          'g',
          s('rect', { x: L + i * bw, y: T, width: bw, height: H - B - T, fill: 'transparent' }),
          n
            ? s('rect.here', { x: L + i * bw + 1, y: y(n), width: Math.max(1, bw - 2), height: y(0) - y(n), rx: 2 })
            : null,
        ),
        [
          `${clock(i * 60)} to ${clock(i * 60 + 60)}`,
          n === before[i] ? `${n} crews at work` : `${before[i]} crews at work, then ${n}`,
        ],
      ),
    ),
    s('path.was', { d: before.map((n, i) => `${i ? 'L' : 'M'}${L + i * bw},${y(n)}H${L + (i + 1) * bw}`).join('') }),
    hourMarks(m => L + (m / 60) * bw, H - 3, 1440, W < 420 ? 360 : 180),
  );
}

// Trucks on site at each half hour: bars for an average day, a line for the most on any day.
export function onSite(box, { usual, most }) {
  const { W, H } = frame(box, 150),
    L = 30,
    B = 18,
    T = 8,
    top = Math.max(2, ...most) * 1.08,
    every = tidy(top / 4),
    step = Math.max(1, Math.round(every)),
    bw = (W - L) / 48,
    y = v => T + (1 - v / top) * (H - B - T),
    g = [];
  for (let v = 0; v <= top; v += step)
    g.push(
      s('line.grid', { x1: L, x2: W, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 6, y: y(v) + 3.5, 'text-anchor': 'end' }, v),
    );
  usual.forEach((v, i) =>
    g.push(
      hover(
        s(
          'g',
          s('rect', { x: L + i * bw, y: T, width: bw, height: H - B - T, fill: 'transparent' }),
          s('rect.usual', { x: L + i * bw + 1, y: y(v), width: Math.max(1, bw - 2), height: y(0) - y(v), rx: 2 }),
        ),
        [
          `${clock(i * 30)} to ${clock(i * 30 + 30)}`,
          `${v.toFixed(1)} trucks on site on an average day`,
          `${most[i]} at the most`,
        ],
      ),
    ),
  );
  g.push(
    s('path.most', { d: most.map((v, i) => `${i ? 'L' : 'M'}${L + i * bw} ${y(v)}H${L + (i + 1) * bw}`).join('') }),
    ...hourMarks(m => L + (m / 60) * 2 * bw, H - 3, 1440, W < 420 ? 360 : 180),
  );
  return s(
    'svg.chart.onsite',
    {
      viewBox: `0 0 ${W} ${H}`,
      width: W,
      height: H,
      role: 'img',
      'aria-label': 'Trucks on site through the day, on average and at the most',
    },
    g,
  );
}

// Lines over a shared x axis. series: [{ name, color, values }]
export function lines(box, xs, series, { xLabel = v => v, yLabel = v => v, target, targetName, mark } = {}) {
  const { W, H } = frame(box, 160),
    L = 52,
    R = 110,
    B = 24,
    T = 10,
    all = series.flatMap(q => q.values).filter(v => v != null),
    step = tidy((Math.max(...all, target ?? 0) * 1.04) / 4 || 1),
    top = step * 4,
    x = i => L + (i / (xs.length - 1)) * (W - L - R),
    y = v => T + (1 - v / top) * (H - B - T),
    g = [];
  for (let i = 0; i <= 4; i++)
    g.push(
      s('line.grid', { x1: L, x2: W - R, y1: y((top * i) / 4), y2: y((top * i) / 4) }),
      s('text.axis', { x: L - 6, y: y((top * i) / 4) + 3.5, 'text-anchor': 'end' }, yLabel((top * i) / 4)),
    );
  xs.forEach((v, i) => {
    if (xs.length < 8 || i % 2 === 0) g.push(s('text.axis', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, xLabel(v)));
  });
  if (target != null)
    g.push(
      s('line.goal', { x1: L, x2: W - R, y1: y(target), y2: y(target) }),
      s('text.axis', { x: L + 4, y: y(target) - 5 }, targetName),
    );
  const tip = q => q.values.findLastIndex(v => v != null),
    ends = series
      .filter(q => tip(q) >= 0)
      .map(q => ({ q, y: y(q.values[tip(q)]) }))
      .sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => {
    if (i && e.y - ends[i - 1].y < 15) e.y = ends[i - 1].y + 15;
  });
  for (const { q, y: at } of ends)
    g.push(
      s('path.line', {
        d: q.values
          .map((v, i) => (v == null ? '' : `${i && q.values[i - 1] != null ? 'L' : 'M'}${x(i)} ${y(v)}`))
          .join(''),
        stroke: q.color,
      }),
      s('text.name', { x: W - R + 8, y: at + 4 }, q.name),
      s('circle', { cx: x(tip(q)), cy: y(q.values[tip(q)]), r: 4, fill: q.color }),
    );
  if (mark != null) g.push(s('line.now', { x1: x(mark), x2: x(mark), y1: T, y2: H - B }));
  xs.forEach((v, i) =>
    g.push(
      hover(
        s('rect', {
          x: x(i) - (W - L - R) / xs.length / 2,
          y: 0,
          width: (W - L - R) / xs.length,
          height: H - B,
          fill: 'transparent',
        }),
        [xLabel(v), ...series.filter(q => q.values[i] != null).map(q => `${q.name}: ${yLabel(q.values[i])}`)],
      ),
    ),
  );
  const says = ends.map(
    ({ q }) => `${q.name}: ${yLabel(q.values.find(v => v != null))} to ${yLabel(q.values[tip(q)])}`,
  );
  return s(
    'svg.chart',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': says.join('. ') || 'No values yet' },
    g,
  );
}

// Every simulated day as a dot on one line, with the usual range as a band.
export function strip(values, { target, format, better = 'low' }) {
  const W = 460,
    H = 46,
    v = [...values].sort((a, b) => a - b),
    lo = Math.min(v[0], target ?? Infinity),
    hi = Math.max(v.at(-1), target ?? -Infinity),
    pad = (hi - lo) * 0.06 || 1,
    x = a => 6 + ((a - lo + pad) / (hi - lo + 2 * pad)) * (W - 12),
    q = p => v[Math.min(v.length - 1, Math.floor(p * v.length))],
    g = [];
  g.push(s('rect.band', { x: x(q(0.05)), y: 7, width: Math.max(3, x(q(0.95)) - x(q(0.05))), height: 24, rx: 4 }));
  if (target != null) g.push(s('line.goal', { x1: x(target), x2: x(target), y1: 4, y2: 34 }));
  // days with nearly the same value sit above and below each other
  const lanes = [
    [19, -99],
    [12.5, -99],
    [25.5, -99],
  ];
  v.forEach(a => {
    const lane = lanes.find(l => x(a) - l[1] > 6.5) ?? lanes.reduce((p, l) => (l[1] < p[1] ? l : p));
    lane[1] = x(a);
    g.push(
      hover(
        s('circle.day', {
          cx: x(a),
          cy: lane[0],
          r: 3.3,
          class: `day${target != null && (better === 'low' ? a > target : a < target) ? ' bad' : ''}`,
        }),
        format(a),
      ),
    );
  });
  g.push(
    s('text.axis', { x: 6, y: 44 }, format(lo)),
    s('text.axis', { x: W - 6, y: 44, 'text-anchor': 'end' }, format(hi)),
  );
  return s('svg.strip', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid meet' }, g);
}

// Money back since today, next to a base line. Purchases are paid when a year starts, so the lines drop there.
// lines: [{ name, color, points: [[year, $]], main }]. columns under it can line up with PAYBACK.left and PAYBACK.right
// How two groups are spread, as pairs of bars. each: { name, color, values in % }, step: minutes in one pair
export function spread(box, step, groups) {
  const { W, H } = frame(box, 150),
    L = 34,
    B = 20,
    T = 8,
    n = groups[0].values.length,
    top = Math.max(...groups.flatMap(g => g.values)) * 1.06,
    every = [5, 10, 20, 25, 50].find(v => top / v <= 4.5) ?? 50,
    w = (W - L) / n,
    bar = Math.min(26, (w - 8) / groups.length),
    y = v => T + (1 - v / top) * (H - B - T),
    time = m =>
      m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h` : `${m / 60} h`,
    g = [];
  for (let v = 0; v <= top; v += every)
    g.push(
      s(v ? 'line.grid' : 'line.base', { x1: L, x2: W, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 6, y: y(v) + 3.5, 'text-anchor': 'end' }, `${v}%`),
    );
  for (let i = 0; i < n; i++) {
    const x = L + i * w + (w - bar * groups.length - 2) / 2,
      marks = groups.map((q, k) =>
        q.values[i] > 0
          ? s('rect', {
              x: x + k * (bar + 2),
              y: y(q.values[i]),
              width: bar,
              height: Math.max(1.5, y(0) - y(q.values[i])),
              rx: Math.min(3, bar / 3),
              fill: q.color,
            })
          : null,
      );
    g.push(
      hover(s('g', s('rect', { x: L + i * w, y: 0, width: w, height: H - B, fill: 'transparent' }), marks), [
        i < n - 1 ? `${time(i * step)} to ${time((i + 1) * step)} on site` : `More than ${time(i * step)} on site`,
        ...groups.map(q => `${q.name}: ${Math.round(q.values[i])}% of trucks`),
      ]),
    );
    if (w > 44 || i % 2 === 0)
      g.push(s('text.axis', { x: L + i * w, y: H - 4, 'text-anchor': 'middle' }, i ? time(i * step) : ''));
  }
  return s(
    'svg.chart',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': box.title || null },
    g,
  );
}

const FRONT = { left: 58, right: 14 };
export const PAYBACK = { left: 58, right: 132 };
// What each amount of money brings, one site after the other. points: [{ name, x: money put in, y: better off }], in order. at: { budget, x, y } is what is chosen.
export function frontier(box, points, { at, format }) {
  const { W, H } = frame(box, 170),
    { left: L, right: R } = FRONT,
    B = 20,
    T = 20,
    right = points.at(-1).x,
    most = Math.max(...points.map(p => p.y)),
    step = tidy(most / 3.4),
    x = v => L + (v / right) * (W - L - R),
    y = v => T + (1 - v / (most * 1.04)) * (H - B - T),
    path = `M${x(0)} ${y(0)}${points.map(p => `L${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)}`).join('')}`,
    g = [];
  for (let v = 0; v <= most; v += step)
    g.push(
      s(v ? 'line.grid' : 'line.base', { x1: L, x2: W - R, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 7, y: y(v) + 3.5, 'text-anchor': 'end' }, v ? format(v) : '$0'),
    );
  g.push(
    s('text.axis', { x: L, y: H - 4 }, '$0'),
    s('text.axis', { x: W - R, y: H - 4, 'text-anchor': 'end' }, `${format(right)} to buy`),
    s('path.gain', { d: `${path}L${x(right)} ${y(0)}Z`, fill: 'var(--glow)' }),
    s('path.line.main', { d: path, stroke: 'var(--glow)' }),
  );
  if (at)
    g.push(
      s('line.budget', { x1: x(Math.min(right, at.budget)), x2: x(Math.min(right, at.budget)), y1: T - 8, y2: H - B }),
    );
  points.forEach((p, i) => {
    const before = points[i - 1] ?? { x: 0, y: 0 },
      px = x(p.x),
      wide = px - x(before.x);
    g.push(
      s('circle', { cx: px, cy: y(p.y), r: 4.5, fill: 'var(--glow)' }),
      wide > 60 || i === points.length - 1
        ? s('text.name', { x: px - 9, y: y(p.y) - 9, 'text-anchor': 'end' }, p.name)
        : null,
      hover(s('rect', { x: x(before.x), y: 0, width: Math.max(1, wide), height: H - B, fill: 'transparent' }), [
        p.name,
        `${format(p.x - before.x)} to buy`,
        `${format(p.y - before.y)} better off after five years`,
      ]),
    );
  });
  if (at?.x) g.push(s('circle.back', { cx: x(at.x), cy: y(at.y), r: 7 }));
  return s(
    'svg.chart',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': box.title || null },
    g,
  );
}

export function payback(box, series, { years, base, back, format }) {
  const { W, H } = frame(box, 170),
    { left: L, right: R } = W < 560 ? { left: 46, right: 14 } : PAYBACK,
    named = W >= 560,
    B = 8,
    T = 12,
    all = series.flatMap(q => q.points.map(p => p[1])),
    step = tidy((Math.max(1, ...all) - Math.min(0, ...all)) / 4.2),
    top = Math.max(step, ...all) * 1.05,
    low = Math.min(0, ...all) * 1.07,
    lo = Math.ceil(low / step) * step,
    x = v => L + (v / years) * (W - L - R),
    y = v => T + ((top - v) / (top - low)) * (H - B - T),
    path = p => p.map((q, i) => `${i ? 'L' : 'M'}${x(q[0]).toFixed(1)} ${y(q[1]).toFixed(1)}`).join(''),
    g = [];
  for (let v = all.length ? lo : 0; v <= (all.length ? top : 0); v += step)
    g.push(
      s(Math.abs(v) < 1 ? 'line.base' : 'line.grid', { x1: L, x2: W - R, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 7, y: y(v) + 3.5, 'text-anchor': 'end' }, Math.abs(v) < 1 ? '$0' : format(v)),
    );
  for (let i = 1; i < years; i++) g.push(s('line.grid', { x1: x(i), x2: x(i), y1: T, y2: H - B }));
  const main = series.find(q => q.main);
  if (main?.points.length > 1)
    g.push(
      s('path.gain', {
        d: `${path(main.points)}L${x(main.points.at(-1)[0])} ${y(0)}L${x(0)} ${y(0)}Z`,
        fill: main.color,
      }),
    );
  const ends = [{ name: base, y: y(0) }, ...series.map(q => ({ ...q, y: y(q.points.at(-1)[1]) }))].sort(
    (a, b) => a.y - b.y,
  );
  // names that would touch move apart, away from the edges
  for (let n = 0; n < 40; n++)
    ends.forEach((e, i) => {
      const next = ends[i + 1];
      e.at ??= e.y;
      if (next && (next.at ?? next.y) - e.at < 15) {
        e.at -= 1;
        next.at = (next.at ?? next.y) + 1;
      }
      e.at = Math.max(T, Math.min(H - B, e.at));
    });
  for (const q of [...series].sort((a, b) => !!a.main - !!b.main))
    g.push(
      s(`path.line${q.main ? '.main' : ''}`, { d: path(q.points), stroke: q.color }),
      s('circle', { cx: x(q.points.at(-1)[0]), cy: y(q.points.at(-1)[1]), r: q.main ? 4.5 : 3.5, fill: q.color }),
    );
  if (named)
    for (const e of ends) g.push(s(`text.name${e.main ? '.main' : ''}`, { x: W - R + 10, y: e.at + 4 }, e.name));
  if (back > 0) {
    g.push(
      s('circle.back', { cx: x(back), cy: y(0), r: 6 }),
      s('text.name.main', { x: x(back) + 11, y: y(0) + 17 }, 'Paid back'),
    );
  }
  const at = (q, i) => q.points.filter(p => p[0] <= i).at(-1)?.[1];
  for (let i = 0; i < years; i++) {
    const seen = series.filter(q => q.points.at(-1)[0] > i);
    if (seen.length)
      g.push(
        hover(s('rect', { x: x(i), y: 0, width: x(i + 1) - x(i), height: H - B, fill: 'transparent' }), [
          `At the end of year ${i + 1}`,
          ...seen.map(q => `${q.name}: ${format(at(q, i + 1 - 1e-9 + 1e-6) ?? 0)}`),
        ]),
      );
  }
  return s(
    'svg.chart',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': box.title || null },
    g,
  );
}

// Every day of a trial, with the average before and since the change, and where the days would be without it.
// list: [{ date, value, note }], from: the first day of the change, r: { before, since, by, low, high }, pick(date): another first day
export function trial(box, list, { from, r, format, name, day, pick }) {
  const { W, H } = frame(box, 200),
    L = 46,
    R = 14,
    T = 22,
    B = 22,
    most = Math.max(1, ...list.map(d => d.value)) * 1.06,
    step = tidy(most / 3.6),
    wide = (W - L - R) / list.length,
    x = i => L + (i + 0.5) * wide,
    y = v => T + (1 - Math.max(0, Math.min(most, v)) / most) * (H - T - B),
    split = L + list.findIndex(d => d.date >= from) * wide,
    g = [];
  for (let v = 0; v <= most; v += step)
    g.push(
      s(v ? 'line.grid' : 'line.base', { x1: L, x2: W - R, y1: y(v), y2: y(v) }),
      s('text.axis', { x: L - 7, y: y(v) + 3.5, 'text-anchor': 'end' }, format(v)),
    );
  const every = Math.ceil(list.length / Math.max(2, Math.floor((W - L - R) / 84)));
  list.forEach((d, i) => {
    if (i % every === 0 && x(i) < W - R - 30)
      g.push(s('text.axis', { x: x(i), y: H - 5, 'text-anchor': 'middle' }, day(d.date)));
  });
  g.push(
    s('rect.maybe', {
      x: split,
      y: y(r.since - r.low),
      width: W - R - split,
      height: Math.max(1, y(r.since - r.high) - y(r.since - r.low)),
    }),
    s('line.without', { x1: split, x2: W - R, y1: y(r.since - r.by), y2: y(r.since - r.by) }),
    s('line.level', { x1: L, x2: split, y1: y(r.before), y2: y(r.before) }),
    s('line.level.new', { x1: split, x2: W - R, y1: y(r.since), y2: y(r.since) }),
  );
  g.push(
    s('line.budget', { x1: split, x2: split, y1: T - 8, y2: H - B }),
    s(
      'text.name',
      { x: split + (split > W - 110 ? -7 : 7), y: T - 7, 'text-anchor': split > W - 110 ? 'end' : 'start' },
      'The change',
    ),
  );
  list.forEach((d, i) =>
    g.push(
      s(`circle.day${d.date >= from ? '.new' : ''}`, {
        cx: x(i),
        cy: y(d.value),
        r: Math.min(4.5, Math.max(2.5, wide * 0.3)),
      }),
      hover(
        s('rect', {
          x: L + i * wide,
          y: 0,
          width: wide,
          height: H - B,
          fill: 'transparent',
          class: 'pick',
          onclick: () => pick(d.date),
        }),
        [day(d.date), `${format(d.value)} ${name}`, d.note, 'Click if the change started on this day'],
      ),
    ),
  );
  return s(
    'svg.chart',
    { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': box.title || null },
    g,
  );
}
