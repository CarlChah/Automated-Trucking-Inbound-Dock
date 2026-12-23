// The live site view and the door timeline, both on canvas.
import { DAY } from '../config.js';
import { SITE } from '../site.js';
import { clock } from '../time.js';

export const COLORS = { driver: '#3987e5', av: '#199e70', both: '#ecebe8', auto: '#199e70', yard: '#e8a90c', crit: '#e05252', ink: '#ecebe8', muted: '#96958f', empty: '#4a4c53' };
const DISPLAY = "'Barlow Condensed','Arial Narrow',sans-serif", MONO = "'IBM Plex Mono',monospace";
const { W, H, bx0, bx1, by0, by1, rx0, rx1, ry0, ry1, parkY, roadY, gateY, gateIn, gateOut } = SITE;

export function fit(canvas, height, view) {   // match the canvas to its size on screen; view is the width in drawing units
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth || 800, h = typeof height === 'function' ? height(w) : height;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.height = `${h}px`; }
  const g = canvas.getContext('2d'), k = dpr * (view ? w / view : 1);
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, view ?? w, view ? h * view / w : h);
  return { g, w, h };
}
const box = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
function label(g, text, x, y, { size = 5.5, font = DISPLAY, weight = 600, color = COLORS.muted, align = 'center' } = {}) {
  g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.fillText(text, x, y);
}

/* ---------- vehicles ---------- */
// Trailers standing in the yard or at a door, then trucks. A towed trailer sits behind its yard tractor.
export function visibleUnits(sim, t) {
  const out = [], seen = new Set(), add = (u, p) => { if (!seen.has(u)) { seen.add(u); out.push({ u, ...p }); } };
  const place = u => { if (!u.tow) return sim.posAt(u, t); const p = sim.posAt(u.tow, t); return { x: p.x - Math.cos(p.h) * 10, y: p.y - Math.sin(p.h) * 10, h: p.h }; };
  for (const T of sim.tractors) if (T.towing) add(T.towing, place(T.towing));
  for (const s of [...sim.stalls, ...sim.doors]) if (s.unit && s.unit.trailer) add(s.unit, place(s.unit));
  let inside = 0, queued = 0;
  for (const u of sim.trucks) {
    if (u.st === 'scheduled' || u.st === 'gone') continue;
    if (u.st === 'gateQueue') { add(u, { x: gateOut + 22 + queued++ * 24, y: roadY, h: Math.PI }); continue; }
    const p = sim.posAt(u, t);
    if (u.st === 'waiting') { add(u, { x: rx1, y: ry1 - 24 - inside++ * 34, h: -Math.PI / 2 }); continue; }   // line up on the ring road
    add(u, p);
  }
  return out;
}
function drawUnit(g, { u, x, y, h }, sim, t, selected) {
  const color = u.driverless ? COLORS.av : COLORS.driver;
  g.save(); g.translate(x, y); g.rotate(h - Math.PI / 2);
  if (!u.bare) {
    g.fillStyle = u.empty ? COLORS.empty : color; box(g, -4.2, -24, 8.4, 30, 1.2); g.fill();
    if (u.st === 'unloading') { const left = 1 - Math.min(1, (t - u.tl.start) / u.tl.need); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(-3, -22 + 26 * (1 - left), 1.6, 26 * left); }
  }
  if (!u.trailer) {
    g.fillStyle = u.driverless ? '#7fd3b3' : '#d6d4cf'; box(g, -3.8, 7, 7.6, 7.5, 1.5); g.fill();
    if (u.driverless) { g.fillStyle = '#0c0d0f'; g.beginPath(); g.arc(-2.5, 12.5, 0.9, 0, 7); g.arc(2.5, 12.5, 0.9, 0, 7); g.fill(); }   // sensors instead of a windscreen
    else { g.fillStyle = '#0c0d0f'; g.fillRect(-2.8, 11.5, 5.6, 1.8); }
    const past = u.tl.arrive != null && u.tl.out == null && t - u.tl.arrive > sim.cfg.free;
    if (past || selected) { g.strokeStyle = past ? COLORS.crit : COLORS.ink; g.lineWidth = 1.3; if (u.bare) box(g, -5.6, 5.5, 11.2, 11, 2); else box(g, -5.6, -25.4, 11.2, 41.4, 2); g.stroke(); }
  } else {
    g.fillStyle = COLORS.muted; g.fillRect(-1, 6, 2, 3);
    if (selected) { g.strokeStyle = COLORS.ink; g.lineWidth = 1.3; box(g, -5.6, -25.4, 11.2, 35, 2); g.stroke(); }
  }
  g.restore();
}

/* ---------- site ---------- */
export const VIEW = W + 8;
export function drawYard(canvas, sim, t, selected) {
  const { g } = fit(canvas, w => Math.round(w * H / VIEW), VIEW);
  g.save(); g.translate(4, 0);
  // ground, ring road, gate lanes, public road
  g.fillStyle = '#121316'; g.fillRect(rx0 - 12, 0, gateOut + 14 - (rx0 - 12), gateY + 6);
  g.strokeStyle = '#212328'; g.lineWidth = 14; g.strokeRect(rx0, ry0 + 1, rx1 - rx0, ry1 - ry0 - 1);
  g.strokeStyle = 'rgba(250,178,25,.2)'; g.lineWidth = 0.6; g.setLineDash([4, 4]); g.strokeRect(rx0, ry0 + 1, rx1 - rx0, ry1 - ry0 - 1); g.setLineDash([]);
  g.fillStyle = '#212328'; g.fillRect(gateIn - 6, ry1 - 7, gateOut - gateIn + 12, roadY - ry1 + 7); g.fillRect(rx1, ry1 - 7, gateOut - rx1, 14);
  g.fillStyle = '#17181b'; g.fillRect(-10, roadY - 8, W + 20, 16);
  g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 0.6; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(-10, roadY); g.lineTo(W + 10, roadY); g.moveTo((gateIn + gateOut) / 2, ry1 + 6); g.lineTo((gateIn + gateOut) / 2, roadY - 8); g.stroke(); g.setLineDash([]);
  label(g, sim.cfg.autoGate ? 'AUTO GATE' : 'GATE', gateOut + 9, gateY - 2, { align: 'left' });
  const checking = sim.gate.busy; g.strokeStyle = checking ? COLORS.crit : '#4ade80'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(gateIn - 6, gateY - 16); g.lineTo(gateIn + 6, gateY - 16); g.stroke();
  // stalls and launch pads
  for (const s of sim.stalls) { g.strokeStyle = 'rgba(255,255,255,.15)'; g.lineWidth = 0.6; g.strokeRect(s.x - 6, parkY - 16, 12, 44); label(g, s.id, s.x, parkY + 34, { size: 4.4, font: MONO, weight: 500 }); }
  label(g, 'YARD', rx0 - 10, parkY + 34, { size: 6, align: 'left' });
  for (const p of sim.pads) { g.strokeStyle = 'rgba(25,158,112,.75)'; g.setLineDash([2, 1.5]); g.strokeRect(p.x - 6, parkY - 16, 12, 44); g.setLineDash([]); label(g, p.id, p.x, parkY + 34, { size: 4.4, font: MONO, weight: 500 }); }
  label(g, 'LAUNCH PADS', 300 - 6, parkY + 41, { size: 5, align: 'left' });
  // building
  const night = !sim.onShift(t); g.fillStyle = night ? '#16171b' : '#1f2025'; g.fillRect(bx0, by0, bx1 - bx0, by1 - by0); g.strokeStyle = 'rgba(255,255,255,.24)'; g.lineWidth = 0.7; g.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
  label(g, 'WAREHOUSE', cx, cy, { size: 9, color: 'rgba(236,235,232,.34)' });
  const crews = sim.unloaders.filter(w => !w.robot), robots = sim.unloaders.filter(w => w.robot), working = l => l.filter(w => w.unit).length;
  label(g, [`${working(crews)} of ${crews.length} crews working${night ? ' · off shift' : ''}`, robots.length ? `${working(robots)} of ${robots.length} robots working` : ''].filter(Boolean).join(' · '), cx, cy + 9, { size: 5.5, color: 'rgba(236,235,232,.6)' });
  // doors
  for (const d of sim.doors) {
    const flat = d.ny !== 0, c = COLORS[d.type];
    g.fillStyle = c; g.globalAlpha = d.unit ? 1 : 0.4;
    if (flat) g.fillRect(d.x - 4.5, d.ny > 0 ? d.y - 2.2 : d.y, 9, 2.2); else g.fillRect(d.nx > 0 ? d.x - 2.2 : d.x, d.y - 4.5, 2.2, 9);
    g.globalAlpha = 1; label(g, d.id, d.x - d.nx * 7, d.y - d.ny * 5 + 1.5, { size: 4.4, font: MONO, weight: 500, color: '#c4c3bf' });
  }
  for (const v of visibleUnits(sim, t)) drawUnit(g, v, sim, t, selected === v.u.key);
  for (const T of sim.tractors) {
    const p = sim.posAt(T, t); g.save(); g.translate(p.x, p.y); g.rotate(p.h - Math.PI / 2); g.fillStyle = COLORS.yard; g.globalAlpha = sim.cfg.autoYard || !night || T.task ? 1 : 0.4; box(g, -3.4, -3, 6.8, 7.5, 1.4); g.fill(); g.restore();
  }
  g.restore();
}
export const toSite = (canvas, e) => { const r = canvas.getBoundingClientRect(), k = VIEW / r.width; return { x: (e.clientX - r.left) * k - 4, y: (e.clientY - r.top) * k }; };
export function unitAt(sim, t, p) {
  let best = null, reach = 15;
  for (const v of visibleUnits(sim, t)) { const back = v.u.bare ? -10 : 8, d = Math.hypot(v.x - Math.cos(v.h) * back - p.x, v.y - Math.sin(v.h) * back - p.y); if (d < reach) { reach = d; best = v.u; } }
  return best;
}

/* ---------- door timeline ---------- */
export function drawGantt(canvas, sim, t) {
  const rowH = 22, top = 22, left = 34, right = 8, { g, w } = fit(canvas, top + sim.doors.length * rowH + 4);
  const span = Math.max(DAY, Math.min(t, 2 * DAY)), X = m => left + Math.max(0, Math.min(span, m)) / span * (w - left - right), bottom = top + sim.doors.length * rowH;
  const c = sim.cfg; g.fillStyle = 'rgba(255,255,255,.035)';
  for (const d of [-1, 0, 1]) { const a = X(d * DAY + c.shiftStart * 60), b = X(d * DAY + (c.shiftStart + c.shiftHours) * 60); if (b > a) g.fillRect(a, top - 4, b - a, bottom - top + 4); }
  g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.07)';
  for (let h = 0; h <= span / 60; h += span > DAY ? 6 : 3) { g.beginPath(); g.moveTo(X(h * 60), top - 4); g.lineTo(X(h * 60), bottom); g.stroke(); label(g, clock(h * 60 % DAY), Math.min(X(h * 60), w - 18), 12, { size: 10.5, font: MONO, weight: 500 }); }
  sim.doors.forEach((d, i) => {
    const y = top + i * rowH + 3, bh = rowH - 6; label(g, d.id, 4, y + 12, { size: 10.5, font: MONO, weight: 500, align: 'left' });
    for (const v of d.visits) {
      const x0 = X(v.t0), x1 = X(v.t1 ?? t); if (x1 <= x0) continue;
      g.save(); g.beginPath(); g.rect(x0, y, x1 - x0, bh); g.clip(); g.fillStyle = '#1d1e22'; g.fillRect(x0, y, x1 - x0, bh); g.strokeStyle = '#4a4c53'; g.beginPath(); for (let k = x0 - bh; k < x1; k += 5) { g.moveTo(k, y + bh); g.lineTo(k + bh, y); } g.stroke(); g.restore();
      if (v.start == null || v.start > t) continue;
      const a = X(v.start), b = Math.max(a + 1, X(v.end ?? t)); g.fillStyle = v.u.driverless ? COLORS.av : COLORS.driver; g.beginPath(); g.roundRect(a, y, b - a - 1, bh, 2); g.fill();
      const name = v.u.id.replace(/^IN-/, ''); g.font = '600 10px sans-serif'; if (b - a > g.measureText(name).width + 6) label(g, name, a + 4, y + 12, { size: 10, font: "'IBM Plex Sans',sans-serif", color: '#fff', align: 'left' });
    }
  });
  if (t < span) { g.strokeStyle = COLORS.ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(t), top - 6); g.lineTo(X(t), bottom); g.stroke(); }
}
