// "Your trucks today": what the file says by itself, before anything is simulated.
import { workdays } from '../data.js';
import { FEW, SLACK, bills, facts } from '../facts.js';
import { clock } from '../time.js';
import { big, link, paper, safe } from './brief.js';
import { hover, onSite } from './charts.js';
import { csv } from './csv.js';
import { button, count, h, icon, minutes, put, saveFile } from './dom.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const whole = v => String(Math.round(v));
const at = hour => `${String(hour).padStart(2, '0')}:00`;
const past = free => (free % 60 ? `${whole(free)} minutes` : `${free / 60} ${free === 60 ? 'hour' : 'hours'}`); // "2 hours"
const lost = hours => (hours < 9.5 ? hours.toFixed(1).replace('.0', '') : whole(hours));

// The answer in a title and a few sentences. target: the share of held trucks to stay under
export function factsWords(f, target) {
  const good = f.held <= target,
    long = past(f.free);
  return {
    good,
    title:
      f.held < 0.5
        ? `Almost no truck stays longer than ${long}`
        : `${whole(f.held)} of every 100 trucks stay longer than ${long}`,
    text: `Half of your trucks leave within ${minutes(f.median)}, and one in ten takes longer than ${minutes(f.slow)}.${
      f.hours >= 0.5
        ? ` The time past ${long} adds up to ${lost(f.hours)} hours a day. At $${f.rate} an hour, that is ${big(f.cost)} a day.`
        : ''
    }${
      f.when && !good
        ? ` ${whole(f.when.over * 100)}% of it comes from the ${whole(f.when.trucks * 100)}% of trucks that arrive between ${at(f.when.from)} and ${at(f.when.to)}.`
        : ''
    }`,
  };
}

// When the clock starts for a truck that comes early
const BILLS = {
  from: 'NexaSphere, on checking carrier bills',
  url: 'https://nexasphere.io/blog/detention-and-lumper-accessorials-how-to-audit-a-carrier-invoice-line',
};

// What to do with it, the most useful first: [{ title, text, act, from, url }]
export function factsSteps(f, target, { matched }) {
  const out = [],
    off = f.booked && [
      ['early', f.booked.early],
      ['late', f.booked.late],
    ];
  if (f.held > target)
    out.push(
      f.when
        ? {
            title: `Book fewer trucks between ${at(f.when.from)} and ${at(f.when.to)}`,
            text: matched
              ? 'Handoff finds which trucks to move, and to what hour.'
              : 'Let Handoff find the crews and the gate time that give these times. Then it can say which trucks to move, and to what hour.',
            act: matched ? 'free' : 'match',
          }
        : {
            title: 'Trucks wait at any hour',
            text: matched
              ? 'Moving bookings will not be enough. See what is short: people, doors or time at the gate.'
              : 'Moving bookings will not be enough. Let Handoff find what is short: people, doors or time at the gate.',
            act: matched ? 'case' : 'match',
          },
    );
  for (const c of f.carriers.filter(c => c.verdict === 'slow').slice(0, 2))
    out.push({
      title: `Talk to ${c.name}`,
      text: `${whole(c.held)}% of its trucks are held. Other trucks at the same hours: ${whole(c.expected)}%. Ask about papers, loads that have to be sorted, and drivers who are not ready.`,
    });
  for (const [name, g] of off || [])
    if (g.trucks >= 20 && g.share >= 10 && g.held >= 1.4 * f.booked.onTime.held && g.held > target)
      out.push({
        title: `Trucks that come ${name} wait longer`,
        text: `${whole(g.share)}% come more than ${SLACK} minutes ${name}. ${whole(g.held)}% of them are held, next to ${whole(f.booked.onTime.held)}% of the ones on time.`,
      });
  if (f.bill && f.hours >= 0.5) {
    const early = f.cost - f.bill.owed,
      some = v => v >= 0.03 * f.cost,
      dollars = v => (v < 1000 ? `$${Math.round(v / 10) * 10}` : big(v));
    out.push({
      title: 'Check the bills for waiting',
      text: [
        some(early)
          ? `Most agreements start the clock at the booked time when a truck comes early. Then ${dollars(early)} of the ${big(f.cost)} a day is not owed. The list says which trucks.`
          : `The list has every truck that stayed too long, with its minutes past ${past(f.free)}. Hold it next to what the carriers charge.`,
        some(f.bill.late)
          ? `${some(early) ? 'Another ' : ''}${dollars(f.bill.late)} a day is from trucks that came more than ${SLACK} minutes late. See what your agreement says about those.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      act: 'bills',
      ...(some(early) ? BILLS : {}),
    });
  }
  if (!matched && f.held <= target)
    out.push({
      title: 'Check the model against these times',
      text: 'Then every answer and every price in Handoff is about your site.',
      act: 'match',
    });
  return out;
}

const HEAD = ['Carrier', 'Trucks', 'Half leave within', 'Held', 'Others at the same hours', 'On time'];
const lineOf = (c, booked) => [
  c.name,
  count(c.trucks),
  minutes(c.median),
  `${whole(c.held)}%`,
  c.expected == null ? '–' : `${whole(c.expected)}%`,
  ...(booked ? [`${whole(c.onTime)}%`] : []),
];

function heat(f) {
  const top = Math.max(20, ...f.map.rows.flatMap(r => r.cells.filter(c => c.n >= FEW).map(c => c.held)));
  return h(
    'div.tablebox',
    h(
      'table.waits',
      h(
        'thead',
        h(
          'tr',
          h('th'),
          f.map.from.map(x => h('th', { scope: 'col' }, String(x).padStart(2, '0'), h('i', ':00'))),
        ),
      ),
      h(
        'tbody',
        f.map.rows.map(r =>
          h(
            'tr',
            h('th', { scope: 'row' }, r.weekday == null ? 'All days' : DAYS[r.weekday]),
            r.cells.map((c, i) => {
              const some = c.n >= FEW,
                part = some ? c.held / top : 0,
                cell = h(
                  `td${some ? '' : '.few'}${part > 0.8 ? '.high' : ''}`,
                  { style: { '--part': `${Math.round(6 + 94 * part)}%` } },
                  some ? whole(c.held) : c.n ? '·' : '',
                );
              return hover(cell, [
                `${r.weekday == null ? 'All days' : DAYS[r.weekday]}, ${at(f.map.from[i])} to ${at(f.map.from[i] + 2)}`,
                c.n === 1 ? '1 truck came' : `${c.n} trucks came`,
                some ? `${whole(c.held)}% stayed longer than ${past(f.free)}` : 'Too few to say',
              ]);
            }),
          ),
        ),
      ),
    ),
  );
}

// Fills the page. app: the tool. target: the share of held trucks to stay under
export function factsPage(body, app, target) {
  const days = app.dated(),
    { free, detRate } = app.config(),
    f = days && facts(workdays(days), { free, rate: detRate });
  if (!f) {
    put(
      body,
      h('div.verdict', h('h2', 'Your trucks today'), h('p', 'What your own gate log already says, before anything is simulated: when trucks wait, what it costs, and which carriers are slower than their hours explain.')), // prettier-ignore
      h(
        'div.nosites',
        h('div', icon('clock', 30)),
        h(
          'div',
          h('b', app.source() ? 'Your file does not say when trucks came and left' : 'It takes a file with real times'),
          h('p', 'One row for each truck, with the date, the actual arrival and the departure. A gate log is enough.'),
          h(
            'div.row',
            button('Your data', () => app.openData(), { ico: 'upload', cls: 'primary' }),
            app.source() ? button('Plan one day', () => app.answer('day'), { ico: 'clock' }) : null,
            button('Try a made-up month', () => app.openFacts(), { ico: 'play' }),
          ),
        ),
      ),
    );
    return;
  }
  const v = factsWords(f, target),
    steps = factsSteps(f, target, { matched: !!app.matched() }),
    box = h('div.fill'),
    booked = !!f.booked,
    acts = {
      free: () => button('What can I fix for free?', () => app.answer('free'), { cls: 'small', ico: 'target' }),
      case: () => button('Make the case', () => app.mode('case'), { cls: 'small', ico: 'route' }),
      bills: () => button('List for the bills', () => saveBills(), { cls: 'small', ico: 'download' }),
      match: () => button('Set the model up like my site', () => app.openMatch(), { cls: 'small', ico: 'check' }),
    },
    made = app.madeUp() ? 'A made-up month' : app.source().split('|')[0];
  put(
    body,
    h(
      'div.over',
      h('div.verdict', h('small', `What the file says, before anything is simulated`), h(`h2.${v.good ? 'good' : 'bad'}`, icon(v.good ? 'check' : 'alert', 26), v.title), h('p', v.text)), // prettier-ignore
      h(
        'div.row',
        button('One page', () => save(f, v, steps, app), {
          cls: 'primary',
          ico: 'download',
          title: 'What the file says, on one page to print or send',
        }),
        button('Carriers', () => saveCarriers(f), {
          ico: 'download',
          title: 'Every carrier as a spreadsheet: trucks, time on site, held, on time',
        }),
      ),
    ),
    h(
      'div.split-answer.said',
      h(
        'section',
        h('h3', `Trucks that stay longer than ${past(f.free)}, in % of the ones that come then`),
        heat(f),
        h('h3', 'Trucks on site'),
        h('div.legend', h('span.k.usual', 'Average day'), h('span.k.most', 'Most on any day')),
        box,
        h(
          'p.note',
          `${made}: ${count(f.trucks)} trucks with real times on ${f.days} days. The price of an hour and the ${past(f.free)} are set in Set up, under Costs.`,
        ),
      ),
      h(
        'section.todo',
        h('h3', 'What to do with it'),
        steps.length
          ? h(
              'ol.plain',
              steps.map(s =>
                h(
                  'li',
                  h(
                    'div',
                    h('b', s.title),
                    h(
                      'span',
                      s.text,
                      s.url ? [' ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.from)] : null,
                    ),
                    s.act ? h('div', acts[s.act]()) : null,
                  ),
                ),
              ),
            )
          : h('p.note', 'Nothing stands out. Trucks leave on time, whoever they come from.'),
        f.carriers.length > 1
          ? [
              h('h3', 'Carriers'),
              h(
                'div.tablebox',
                h(
                  'table.compare.small.carriers',
                  h(
                    'thead',
                    h(
                      'tr',
                      ['', 'Trucks', 'Held', 'Others then'].map(x => h('th', x)),
                    ),
                  ),
                  h(
                    'tbody',
                    f.carriers
                      .slice(0, 8)
                      .map(c =>
                        h(
                          'tr',
                          h('th', c.name),
                          h('td', count(c.trucks)),
                          h(
                            `td${c.verdict === 'slow' ? '.no' : c.verdict === 'fast' ? '.yes' : ''}`,
                            h('b', `${whole(c.held)}%`),
                          ),
                          h('td', c.expected == null ? '–' : `${whole(c.expected)}%`),
                        ),
                      ),
                  ),
                ),
              ),
              h(
                'p.note',
                `${f.carriers.length > 8 ? `The 8 with the most time lost, out of ${f.carriers.length}. ` : ''}"Others then" are the other trucks that come at the same hours, so a carrier is not blamed for a busy hour. Only a difference that is almost certainly not chance has a color.`,
              ),
            ]
          : null,
      ),
    ),
  );
  setTimeout(() => box.isConnected && box.append(onSite(box, f.site)));

  function save() {
    saveFile(
      'your-trucks-today.html',
      factsBrief(f, v, steps, {
        source: made,
        date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      }),
      'text/html',
    );
    app.say('Saved. Open it in a browser and print it, or send it on.', 'good');
  }
  function saveBills() {
    const rows = bills(workdays(days), { free, rate: detRate }),
      time = m => clock(((m % 1440) + 1440) % 1440);
    saveFile(
      'waiting-bills.csv',
      csv([
        ['Carrier', 'Truck or load ID', 'Date', 'Booked', 'Came', 'Left', 'Minutes on site', `Minutes past ${past(free)}`, `Dollars at $${detRate} an hour`, 'Look at'], // prettier-ignore
        ...rows.map(r => [r.carrier, r.truck, r.date, time(r.booked), time(r.came), time(r.left), whole(r.stay), whole(r.past), r.dollars.toFixed(2), r.why === 'early' ? 'Came early, so the clock starts at the booking' : r.why === 'late' ? `Came more than ${SLACK} minutes late` : '']), // prettier-ignore
      ]),
      'text/csv',
    );
    app.say(`Saved: ${rows.length} ${rows.length === 1 ? 'truck' : 'trucks'} that stayed too long.`, 'good');
  }
  function saveCarriers() {
    const n = x => Math.round(x * 10) / 10;
    saveFile(
      'carriers.csv',
      csv([
        ['Carrier', 'Trucks', 'Median minutes on site', 'Held %', 'Others at the same hours, held %', ...(booked ? [`Within ${SLACK} min of booking %`] : []), `Hours past ${past(f.free)}`], // prettier-ignore
        ...f.carriers.map(c => [c.name, c.trucks, whole(c.median), n(c.held), c.expected == null ? '' : n(c.expected), ...(booked ? [n(c.onTime)] : []), n(c.over)]), // prettier-ignore
      ]),
      'text/csv',
    );
  }
}

// One page to print or send.
export function factsBrief(f, v, steps, { source, date }) {
  const booked = !!f.booked,
    todo = steps.filter(s => s.act !== 'match' || f.held >= 0.5).map(s => (s.act === 'match' ? { ...s, text: '' } : s)), // the model is no business of the reader
    top = Math.max(20, ...f.map.rows.flatMap(r => r.cells.filter(c => c.n >= FEW).map(c => c.held))),
    shade = c => (c.n < FEW ? '' : ` style="background:rgba(43,108,184,${(0.45 * (c.held / top)).toFixed(2)})"`),
    row = (cells, tag = 'td') =>
      `<tr>${cells.map((x, i) => (i ? `<${tag}>${safe(x)}</${tag}>` : `<th>${safe(x)}</th>`)).join('')}</tr>`;
  return paper(
    'Your trucks today',
    `<p class="sub">What the file says, before anything is simulated. ${safe(source)}, ${safe(count(f.trucks))} trucks on ${safe(f.days)} days. ${safe(date)}</p>
<h1>${safe(v.title)}</h1>
<p class="lead">${safe(v.text)}</p>
<h2>Trucks that stay longer than ${safe(past(f.free))}, in % of the ones that come then</h2>
<div class="box"><table><thead>${row(['', ...f.map.from.map(at)], 'th')}</thead><tbody>${f.map.rows
      .map(
        r =>
          `<tr><th>${r.weekday == null ? 'All days' : DAYS[r.weekday]}</th>${r.cells.map(c => `<td${shade(c)}>${c.n >= FEW ? whole(c.held) : ''}</td>`).join('')}</tr>`,
      )
      .join('')}</tbody></table></div>
<h2>What to do with it</h2>
${todo.length ? `<ol>${todo.map(s => `<li><b>${safe(s.title)}.</b> ${safe(s.text)}${s.url ? ` Source: ${link(s.from, s.url)}.` : ''}</li>`).join('')}</ol>` : '<p>Nothing stands out.</p>'}
${
  f.carriers.length > 1
    ? `<h2>Carriers${f.carriers.length > 12 ? ', the 12 with the most time lost' : ''}</h2>
<div class="box"><table><thead>${row(booked ? HEAD : HEAD.slice(0, -1), 'th')}</thead><tbody>${f.carriers
        .slice(0, 12)
        .map(c => row(lineOf(c, booked)))
        .join('')}</tbody></table></div>`
    : ''
}
<p class="note">Held means longer on site than ${safe(past(f.free))}. The hours are when trucks arrive. Cells with fewer than ${FEW} trucks are left empty.${booked ? ` On time means within ${SLACK} minutes of the booking.` : ''} "Others at the same hours" are the trucks of other carriers that came then, so a carrier is not blamed for a busy hour.</p>
<p class="note">Made with Handoff.</p>`,
  );
}
