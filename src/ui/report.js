// A report that stands on its own: one HTML file with a picture of the site, the answers and the numbers. It prints on two or three pages.
import { LEVERS, matters } from '../advisor.js';
import { QUESTIONS, stepsBy } from '../answers.js';
import { rosterOf } from '../config.js';
import { rosterText } from '../free.js';

const safe = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const list = items => (items.length ? `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '');
const table = (head, rows) =>
  `<table><thead><tr>${head.map(x => `<th>${safe(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(([name, ...cells]) => `<tr><th>${safe(name)}</th>${cells.map(c => `<td>${safe(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// answers: { ready, jam, … }. numbers: rows of [name, your site, a conventional site]. picture: a data address of an image, or null.
export function report({ name, trucks, source, cfg, answers, numbers, picture, date }) {
  const found = Object.entries(QUESTIONS).filter(([k]) => answers[k]),
    good = found.filter(([k]) => answers[k].good).length,
    // what to change, and at which point it is needed
    todo = (k, r) => {
      const steps = r.steps ?? r.changes ?? [],
        { at } = QUESTIONS[k];
      if (!at) return list(steps.map(s => safe(s.text)));
      return list(
        stepsBy(steps).map(
          g =>
            `<b>${safe(g.v <= (r.from ?? trucks) ? 'Now' : at(g.v))}:</b> ${safe(g.list.map(s => s.text).join('. '))}`,
        ),
      );
    };
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Site report: ${safe(name)}</title>
<style>
body{margin:0;background:#fff;color:#14181d;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}main{max-width:860px;margin:0 auto;padding:44px 28px 60px}h1{font-size:34px;line-height:1.1;margin:0 0 6px}h2{font-size:21px;margin:38px 0 10px}.sub{color:#5b6570;margin:0 0 22px}img{width:100%;border-radius:10px;display:block}
.answers{display:grid;grid-template-columns:1fr 1fr;gap:0 34px}article{border-top:2px solid #14181d;padding:12px 0 20px;break-inside:avoid}article small{color:#5b6570}article h3{margin:2px 0 4px;font-size:19px;line-height:1.2}article.yes{border-color:#0c8f5f}article.no{border-color:#c77700}article p{margin:0}ul{margin:8px 0 0;padding-left:18px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:7px 10px 7px 0;border-bottom:1px solid #dfe3e7;font-weight:400}td{font-variant-numeric:tabular-nums}thead th{color:#5b6570;font-size:13px}td:nth-child(2){font-weight:600}.set{columns:2;column-gap:34px;padding:0;list-style:none;margin:0}.set li{display:flex;justify-content:space-between;border-bottom:1px solid #dfe3e7;padding:5px 0;break-inside:avoid}.note{color:#5b6570;font-size:13px;margin-top:34px}
@media (max-width:640px){.answers{grid-template-columns:1fr}.set{columns:1}}@media print{@page{margin:12mm}body{font-size:13px}main{padding:0;max-width:none}h2{break-after:avoid}table,.set{break-inside:avoid}th,td{padding-top:5px;padding-bottom:5px}img{max-height:270px;object-fit:cover}}
</style></head><body><main>
<h1>${safe(name)}</h1>
<p class="sub">${safe(trucks)} trucks a day, ${safe(source)}, ${safe(cfg.share)}% driverless. ${good} of ${found.length} answers are good. ${safe(date)}</p>
${picture ? `<img src="${picture}" alt="The simulated site from above">` : ''}
<h2>What the simulation found</h2>
<div class="answers">${found.map(([k, q]) => `<article class="${answers[k].good ? 'yes' : 'no'}"><small>${safe(q.name)}</small><h3>${safe(answers[k].title)}</h3><p>${safe(answers[k].text)}</p>${todo(k, answers[k])}</article>`).join('')}</div>
<h2>An average day</h2>
${table(['', 'This site', 'A conventional site'], numbers)}
<h2>How the site is set up</h2>
<ul class="set">${Object.entries(LEVERS)
    .filter(([k]) => matters(k, cfg))
    .map(
      ([k, l]) =>
        `<li><span>${safe(l.name)}</span><b>${safe(k === 'level' ? (cfg[k] ? 'Spread evenly' : cfg.cap ? `At most ${cfg.cap} an hour` : 'Chosen by carriers') : cfg[k] === true ? 'Yes' : cfg[k] === false ? 'No' : k === 'shiftHours' ? `${cfg[k]} h` : k === 'crews' && rosterOf(cfg) ? rosterText(cfg) : cfg[k])}</b></li>`,
    )
    .join('')}</ul>
<p class="note">Made with Handoff from simulated days. Costs for robots, robot arms, tractors, gates, doors and van bays are planning figures, not quotes, and how carefully trucks drive is an assumption. Use it to compare sites, not to forecast cost.</p>
</main></body></html>`;
}
