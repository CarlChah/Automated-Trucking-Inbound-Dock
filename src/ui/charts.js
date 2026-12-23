// A small line chart in SVG with a crosshair tooltip.
const NS = 'http://www.w3.org/2000/svg';
const niceMax = v => { const p = 10 ** Math.floor(Math.log10(v || 1)); return [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map(m => m * p).find(m => m >= v); };

// series: [{ name, color, dash, values }]
export function lineChart(host, { title, note, x, xLabel, series, format, target }) {
  const W = 420, H = 210, L = 44, R = 12, T = 12, B = 30;
  const max = niceMax(Math.max(target?.value ?? 0, ...series.flatMap(s => s.values.filter(v => v != null)))), X = i => L + i / (x.length - 1) * (W - L - R), Y = v => T + (1 - v / max) * (H - T - B);
  let s = '';
  for (let k = 0; k <= 4; k++) s += `<line x1="${L}" x2="${W - R}" y1="${Y(max * k / 4)}" y2="${Y(max * k / 4)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 6}" y="${Y(max * k / 4) + 4}" text-anchor="end">${format(max * k / 4)}</text>`;
  x.forEach((v, i) => { if (i % 2 === 0) s += `<text x="${X(i)}" y="${H - 12}" text-anchor="middle">${xLabel(v)}</text>`; });
  if (target) s += `<line x1="${L}" x2="${W - R}" y1="${Y(target.value)}" y2="${Y(target.value)}" stroke="#96958f" stroke-dasharray="4 3"/><text x="${L + 4}" y="${Y(target.value) - 5}">${target.label}</text>`;
  for (const { values, color, dash } of series) {
    const pts = values.map((v, i) => v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean);
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"${dash ? ' stroke-dasharray="6 4"' : ''}/>`;
  }
  s += `<line class="cross" y1="${T}" y2="${H - B}" stroke="rgba(255,255,255,.35)" visibility="hidden"/>`;
  host.innerHTML = `<h3>${title}</h3><p>${note}</p><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}. ${note}">${s}</svg><div class="legend flat">${series.map(q => `<span><svg width="18" height="8" aria-hidden="true" style="width:18px"><line x1="0" x2="18" y1="4" y2="4" stroke="${q.color}" stroke-width="2"${q.dash ? ' stroke-dasharray="5 3"' : ''}/></svg>${q.name}</span>`).join('')}</div><div class="tip" hidden></div>`;
  const svg = host.querySelector('svg'), cross = host.querySelector('.cross'), tip = host.querySelector('.tip');
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), i = Math.max(0, Math.min(x.length - 1, Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (x.length - 1))));
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
    svg.querySelectorAll('circle').forEach(c => c.remove());
    for (const q of series) if (q.values[i] != null) { const c = document.createElementNS(NS, 'circle'); for (const [a, v] of [['cx', X(i)], ['cy', Y(q.values[i])], ['r', 4], ['fill', q.color], ['stroke', '#141518'], ['stroke-width', 2]]) c.setAttribute(a, v); svg.append(c); }
    tip.innerHTML = `<b>${xLabel(x[i])} driverless</b>${series.map(q => `<br>${q.name}: ${q.values[i] == null ? 'none' : format(q.values[i])}`).join('')}`;
    tip.hidden = false; const at = X(i) / W * r.width; tip.style.left = `${at > r.width / 2 ? at - tip.offsetWidth - 10 : at + 10}px`; tip.style.top = '50px';
  });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); svg.querySelectorAll('circle').forEach(c => c.remove()); });
}
