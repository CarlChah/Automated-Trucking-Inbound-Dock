// What years of traffic leave on the ground: tyre marks along the real routes, sealed cracks, repair patches and oil stains.
import { Route, VAN as VAN_TYPE } from '../path.js';
import { SITE, VAN, roads } from '../site.js';

export const WORN = { x0: -78, y0: -78, x1: 420, y1: 281 };
const WIDE = 2.6, // from the middle of a truck to its wheels
  STEP = 0.009; // minutes between two points of a mark
const dark = a => `rgba(9,11,14,${a})`;

// Every kind of drive a truck makes on this site. at: where it stands before, as { x, y, h, road }.
function truckRoutes({ doors, stalls, pads }) {
  const gate = { x: SITE.gateIn, y: SITE.gateY, h: -Math.PI / 2, road: { x: SITE.gateIn, y: SITE.gateY - 1 } };
  const go = (a, b) => new Route(a, roads(a.road, b.road), b);
  const out = a =>
    new Route(a, [
      ...roads(a.road, { x: SITE.rx1, y: SITE.ry1 }),
      { x: SITE.gateOut, y: SITE.gateY },
      { x: SITE.gateOut, y: WORN.y1 },
    ]);
  const pick = (list, i) => list[(i * 5) % list.length];
  return [
    ...stalls.map(s => go(gate, s)),
    ...doors.map(d => go(gate, d)),
    ...doors.flatMap((d, i) => [go(pick(stalls, i), d), go(d, pick(stalls, i + 2)), go(d, pick(pads, i))]),
    ...stalls.map((s, i) => go(s, pick(pads, i))),
    ...pads.flatMap(p => [out(p), out(p), out(p)]),
  ];
}

const vanRoutes = bays =>
  bays.flatMap(b => [
    new Route({ x: VAN.inX, y: VAN.lane, h: 0 }, [], b, 1, VAN_TYPE),
    new Route({ ...b }, [b.road, { x: VAN.outX, y: VAN.lane }, { x: VAN.outX, y: WORN.y0 }], null, 1, VAN_TYPE),
  ]);

// Paints the ground into a canvas. places: { doors, stalls, pads, vanBays } as the site has them. Gives back the tyre marks alone.
export function paintWear(canvas, places) {
  const marks = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }),
    k = canvas.width / (WORN.x1 - WORN.x0);
  const pen = c => {
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, -WORN.x0 * k, -WORN.y0 * k);
    g.lineCap = g.lineJoin = 'round';
    return g;
  };
  const g = pen(canvas),
    m = pen(marks);
  let seed = 11;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* tyre marks: a line for each drive. They are drawn apart and laid down thin, so a busy lane gets dark but never black */
  const mark = (route, wheels, width, strength) => {
    const drift = (R() - 0.5) * 3.2,
      lines = wheels.map(() => []);
    for (let t = 0; t <= route.time; t += STEP) {
      const p = route.at(t);
      wheels.forEach(([along, side, cab], i) => {
        const at = cab ? p.cab : p,
          c = Math.cos(at.h),
          s = Math.sin(at.h);
        lines[i].push([at.x + c * along - s * (side + drift), at.y + s * along + c * (side + drift)]);
      });
    }
    m.lineWidth = width;
    m.strokeStyle = dark(strength);
    for (const line of lines) {
      m.beginPath();
      line.forEach(([x, y], i) => (i ? m.lineTo(x, y) : m.moveTo(x, y)));
      m.stroke();
    }
  };
  const trailer = [-WIDE, WIDE].map(side => [-13, side]),
    tractor = [-WIDE, WIDE].map(side => [-2, side, true]);
  for (const r of truckRoutes(places)) {
    mark(r, trailer, 1.5, 0.12);
    mark(r, tractor, 1.3, 0.07);
  }
  const van = [-1.9, 1.9].map(side => [0, side]);
  for (const r of vanRoutes(places.vanBays)) mark(r, van, 0.8, 0.12);
  g.globalAlpha = 0.34;
  g.drawImage(marks, WORN.x0, WORN.y0, WORN.x1 - WORN.x0, WORN.y1 - WORN.y0);
  g.globalAlpha = 1;

  /* repair patches, with a darker edge where they were sealed */
  const inside = () => [R() * 400, 184 + R() * 60];
  for (let i = 0; i < 11; i++) {
    const [x, y] = inside(),
      w = 8 + R() * 26,
      h = 5 + R() * 12;
    g.fillStyle = dark(0.05 + R() * 0.09);
    g.fillRect(x, y, w, h);
    g.lineWidth = 0.45;
    g.strokeStyle = dark(0.2);
    g.strokeRect(x, y, w, h);
  }

  /* cracks that were filled with tar */
  for (let i = 0; i < 18; i++) {
    let [x, y] = i < 12 ? inside() : [R() < 0.5 ? 10 + R() * 60 : 300 + R() * 100, 20 + R() * 140],
      h = R() < 0.6 ? (R() - 0.5) * 0.5 : Math.PI / 2 + (R() - 0.5) * 0.6;
    g.lineWidth = 0.22 + R() * 0.26;
    g.strokeStyle = dark(0.16 + R() * 0.16);
    g.beginPath();
    g.moveTo(x, y);
    for (let n = 6 + R() * 14; n > 0; n--) {
      h += (R() - 0.5) * 0.42;
      x += Math.cos(h) * 2.2;
      y += Math.sin(h) * 2.2;
      g.lineTo(x, y);
    }
    g.stroke();
  }

  /* oil under the places where trucks stand */
  const spill = (x, y, size, strength) => {
    const c = g.createRadialGradient(x, y, 0, x, y, size);
    c.addColorStop(0, dark(strength));
    c.addColorStop(0.55, dark(strength * 0.55));
    c.addColorStop(1, dark(0));
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, size, size * (0.6 + R() * 0.4), R() * 3, 0, Math.PI * 2);
    g.fill();
  };
  for (const p of [...places.stalls, ...places.doors, ...places.pads]) {
    const c = Math.cos(p.h),
      s = Math.sin(p.h);
    for (let n = 1 + Math.floor(R() * 4); n > 0; n--) {
      const along = 8 + R() * 14,
        side = (R() - 0.5) * 4;
      spill(p.x + c * along - s * side, p.y + s * along + c * side, 0.8 + R() * 2.4, 0.16 + R() * 0.3);
    }
  }

  g.clearRect(SITE.bx0 - 1, SITE.by0 - 1, SITE.bx1 - SITE.bx0 + 2, SITE.by1 - SITE.by0 + 2); // nothing on the floor of the building
  return marks;
}
