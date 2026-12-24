// Several sites in words: which one to get ready first, the page to print and the spreadsheet.
import { MOVES, bought } from '../case.js';
import { ranked, spend } from '../sites.js';
import { big, listOf, matchWords, paper, safe, span } from './brief.js';

const names = list =>
  list.length < 2
    ? (list[0]?.name ?? '')
    : `${list
        .slice(0, -1)
        .map(x => x.name)
        .join(', ')} and ${list.at(-1).name}`;
const upper = v => v[0].toUpperCase() + v.slice(1);
const total = (list, f) => list.reduce((a, s) => a + f(s), 0);
const ofAll = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

// What to do with each site when there is this much money.
export function standing(list, budget) {
  const pick = spend(list, budget);
  return {
    ...pick,
    all: total(
      list.filter(s => s.pays),
      s => s.m.put,
    ),
    rows: ranked(list).map(s => ({
      ...s,
      state: pick.sites.includes(s) ? 'now' : s.pays ? 'later' : 'no',
    })),
  };
}
export const STATES = { now: 'Do it', later: 'Not with this money', no: 'Not yet' };

export function sitesVerdict(list, budget) {
  const { rows, all, put, net } = standing(list, budget),
    pay = rows.filter(s => s.pays),
    now = rows.filter(s => s.state === 'now'),
    no = rows.filter(s => !s.pays),
    n = rows.length,
    waiting = no.length ? ` Buying does not pay back at ${names(no)} yet.` : '';
  if (!pay.length)
    return {
      good: false,
      title: 'Do not buy anything yet, at any site',
      text: `None of the ${ofAll[n] ?? n} sites earns back what it would cost to get it ready, with the cost of money, these prices and this many driverless trucks.`,
    };
  if (!now.length) {
    const least = pay.reduce((a, b) => (b.m.put < a.m.put ? b : a));
    return {
      good: false,
      title: 'This is not enough money for any site',
      text: `The smallest plan that pays back is the one for ${least.name}: ${big(least.m.put)}.`,
    };
  }
  const word = k => ofAll[k] ?? String(k),
    first =
      budget >= all - 1
        ? `${pay.length === n ? `All ${word(n)}` : `${upper(word(pay.length))} of ${word(n)}`} sites are worth the money. Together they take ${big(put)} and leave you ${big(net)} better off after five years.`
        : `With ${big(budget)} you can do ${names(now)}. That leaves you ${big(net)} better off after five years.`;
  return {
    good: true,
    title: now.length === 1 ? `Get ${now[0].name} ready first` : `Start with ${now[0].name}, then ${now[1].name}`,
    text: `${first} ${now[0].name} brings back the most for each dollar.${waiting}`,
  };
}

// The first purchases at a site, as a line of text.
export const firstSteps = s => {
  const list = s.c.steps.list,
    y = Math.min(...list.map(x => x.y));
  return list.length
    ? `Year ${y + 1}: ${list
        .filter(x => x.y === y)
        .map((x, i) => (i ? MOVES[x.move].name.toLowerCase() : MOVES[x.move].name))
        .join(', ')}`
    : 'Nothing to buy';
};
const everything = s => listOf(bought(s.c.asIs[0].cfg, s.c.steps.rows.at(-1).cfg, s.c.f.price));
export const fits = s =>
  s.match
    ? { good: 'fits its own times', rough: 'close to its own times', poor: 'does not fit its own times yet' }[
        s.match.fit
      ]
    : 'no departures in the file to check it with';

export function sitesBrief(list, budget, { source, date }) {
  const { rows, all, put } = standing(list, budget),
    v = sitesVerdict(list, budget),
    f = list[0].c.f;
  return paper(
    'Which site first?',
    `<p class="sub">Getting ${list.length} sites ready for driverless trucks. ${safe(date)}</p>
<h1>${safe(v.title)}</h1>
<p class="lead">${safe(v.text)}</p>
<h2>The sites, in order</h2>
<div class="box"><table><thead><tr><th>Site</th><th></th><th>Trucks a day</th><th>Doing nothing, five years</th><th>Money to buy</th><th>Better off after five years</th><th>Pays back in</th></tr></thead><tbody>${rows
      .map(
        s =>
          `<tr${s.state === 'now' ? ' class="plan"' : ''}><th><b>${safe(s.name)}</b></th><td>${STATES[s.state]}</td><td>${s.trucks}</td><td>${big(s.now, true)}</td><td>${s.m.put ? big(s.m.put, true) : '–'}</td><td>${s.m.put ? big(s.m.net, true) : '–'}</td><td>${s.m.put ? (s.m.back == null ? 'Not in five years' : span(s.m.back)) : '–'}</td></tr>`,
      )
      .join('')}</tbody></table></div>
<p class="note">In order of what each dollar brings back in today's money. ${put < all - 1 ? `With all the money it needs, ${big(all)}, every site that pays back could be done.` : 'Each site can also be done on its own.'}</p>
<h2>What each site needs</h2>
<div class="box"><table><tbody>${rows
      .map(
        s =>
          `<tr><th><b>${safe(s.name)}</b><br><small>${s.cfg.doors} doors, ${s.cfg.stalls} stalls</small></th><td>${safe(firstSteps(s))}.${s.m.put ? ` <small>In five years: ${safe(everything(s))}.</small>` : ''}<br><small>The model ${safe(fits(s))}${s.match ? `: ${safe(matchWords(s.match).times)}` : ''}.</small></td></tr>`,
      )
      .join('')}</tbody></table></div>
<h2>What this is based on</h2>
<p>Trucks ${safe(source)}. Driverless trucks: ${f.shares.map(x => `${x}%`).join(', ')} in years 1 to 5. Trucks a day grow by ${safe(f.growth)}% a year. Each year of each site is simulated on one day, and every purchase is tried in every year. The business case of each site has its options, its risks and where every price is from.</p>
<p class="note" style="margin-top:14px">Made with Handoff. Doors and stalls are estimated from the number of trucks unless somebody entered them. Prices are planning figures, not quotes. Taxes, subsidies and what equipment is still worth after five years are left out.</p>`,
  );
}

const cell = v => (/[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v);
// A cell that starts like a formula would be run by a spreadsheet, so it gets a quote in front.
const plain = v => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export function sitesSheet(list, budget) {
  const { rows } = standing(list, budget);
  return [
    [
      'Order',
      'Site',
      'With this money',
      'Trucks a day',
      'Doors',
      'Trailer stalls',
      'Doing nothing, five years $',
      'Money to buy $',
      'Better off after five years $',
      "The same in today's money $",
      'Most money out at once $',
      'Pays back in years',
      'First steps',
      'Model against its own times',
    ],
    ...rows.map((s, i) => [
      i + 1,
      s.name,
      STATES[s.state],
      s.trucks,
      s.cfg.doors,
      s.cfg.stalls,
      ...[s.now, s.m.put, s.m.net, s.m.now, s.m.most].map(Math.round),
      s.m.put && s.m.back != null ? s.m.back.toFixed(1) : '',
      firstSteps(s),
      fits(s),
    ]),
  ]
    .map(r => r.map(v => cell(plain(v))).join(','))
    .join('\n');
}

// Money put in against money left after five years, one site after the other.
export function curveOf(list) {
  let x = 0,
    y = 0;
  return ranked(list)
    .filter(s => s.pays)
    .map(s => ({ name: s.name, x: (x += s.m.put), y: (y += s.m.net) }));
}
