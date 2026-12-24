// "Which loads first?": the routes in the file, which ones suit a truck without a driver, and a sheet to ask for prices.
import { FIGURES } from '../figures.js';
import { NEAR, RARE, handOver, judge, lanesOf, siteTakes, together } from '../lanes.js';
import { average } from '../score.js';
import { clock } from '../time.js';
import { big, paper, safe } from './brief.js';
import { hover, lines } from './charts.js';
import { csv } from './csv.js';
import { button, count, h, icon, put, saveFile } from './dom.js';

const SHOWN = 12,
  whole = v => String(Math.round(v)),
  held = k => Math.round(k.all.heldPct ?? 0),
  hours = v => (v < 9.95 ? v.toFixed(1).replace('.0', '') : whole(v)),
  and = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`),
  some = v => (v < 0.5 ? 'less than 1' : v < 9.5 ? v.toFixed(1).replace('.0', '') : whole(v)), // trucks
  total = l => l.reduce((a, [, v]) => a + v, 0),
  loads = l => `${count(Math.max(1, l.perWeek))} ${l.perWeek < 1.5 ? 'load' : 'loads'} a week`;

// The answer in a title and two sentences.
export function laneWords(lanes, t, steps) {
  const [a, b, c] = t.go.map(l => l.name),
    asked = lanes.filter(l => l.fit === 'ask').length,
    first = steps[0],
    takes = siteTakes(steps),
    full = !first.k.finished || held(first.k) > 80;
  if (!t.go.length)
    return asked
      ? {
          good: false,
          title: 'How far do your trucks come?',
          text: 'Type in the miles of each route, or add a column "Miles" to your file. Then the routes are put in order.',
        }
      : {
          good: false,
          title: 'No route is ready for a driverless truck',
          text: `They are shorter than ${NEAR} miles, or a truck comes less than ${RARE} times a week. Driverless trucks work on highways, day after day.`,
        };
  const longest = t.go.reduce((x, l) => (l.sooner > x.sooner ? l : x));
  return {
    good: true,
    full,
    title: `Start with ${a}${b ? `, then ${b}${c ? ` and ${c}` : ''}` : ''}`,
    text: `${t.go.length} of ${lanes.length} routes suit a truck without a driver: ${count(t.loads)} of ${count(t.of)} loads a week.${
      longest.sooner >= 1
        ? ` From ${longest.name}, freight arrives ${whole(longest.sooner)} hours sooner, because nobody has to stop and rest.`
        : ''
    } ${
      full
        ? 'The site in Set up is too small for these trucks, so make it like yours before you look at what the routes do to it.'
        : !takes.routes
          ? `This site has to change first: with ${a}, ${takes.why}.`
          : `This site takes ${takes.all ? 'all of them' : takes.routes === 1 ? 'the first one' : `the first ${takes.routes}`} without changes, and trucks held past free time go from ${held(first.k)}% to ${held(takes.step.k)}%.`
    }`,
  };
}

// Why a route can start, or why it keeps its driver for now.
export function reason(l) {
  if (l.fit === 'ask') return 'How far is it?';
  if (l.fit === 'near') return 'Mostly streets, and home by night. Keep the driver.';
  if (l.fit === 'rare') return 'Too few loads to check the route for.';
  if (l.nights) return `The driver has to stop for 10 hours${l.nights > 1 ? `, ${l.nights} times` : ''}.`;
  const [one, none] = ['driver', 'av'].map(k => (l.perDay / l.need[k]).toFixed(1));
  return one === none ? 'It can come at any hour.' : `${none} round trips a day, not ${one}.`;
}

export async function lanesPage(page) {
  const { app, body } = page,
    source = app.source().split('|').slice(0, 2).join('|'),
    sample = !app.source(),
    cfg = app.config(),
    run = page.run;
  if (page.ways?.source !== source) page.ways = { source, miles: new Map(), sites: new Map() };
  const { miles, sites } = page.ways,
    all = lanesOf(app.agenda(), { miles, sample }),
    days = app.days(3),
    bar = h('i');
  put(
    body,
    h(
      'div.found',
      h('h2.asked', 'Which loads should go driverless first?'),
      h('div.progress', bar),
      h('p.note', 'Puts your routes in order, and runs your site with them.'),
    ),
  );
  await new Promise(done => setTimeout(done));
  const { routeMiles, ...rest } = cfg, // every route has its own miles
    key = JSON.stringify([rest, all.map(l => [l.name, l.miles])]);
  let r = sites.get(key);
  if (!r) {
    const site = {
        av: average(days, { ...cfg, share: 100, link: true }).all.turn,
        driver: average(days, { ...cfg, share: 0 }).all.turn,
      },
      lanes = judge(all, { speed: cfg.routeSpeed, usable: cfg.uptime, site }),
      sum = together(lanes),
      steps = await handOver(days, cfg, sum.go, { sample, ...page.steady(run, bar) });
    if (!steps || page.run !== run) return;
    sites.set(key, (r = { lanes, sum, steps }));
  }
  const { lanes, sum, steps } = r,
    v = laneWords(lanes, sum, steps),
    longest = Math.max(1, ...lanes.map(l => (l.road ? total(l.road.driver) : 0))),
    tile = (name, value, text) => h('div.sum', h('span', name), h('b', value), h('small', text)),
    pay = tile('Driver pay in these miles', big(sum.pay, true), 'a year, inside the price you pay today'),
    box = h('div.fill'),
    go = sum.go.length,
    near = lanes.filter(l => l.fit === 'near'),
    takes = siteTakes(steps),
    last = takes.step;
  hover(pay, [
    `$1.028 of every mile, wages and benefits`,
    `${FIGURES.driverPart.from}, US average in 2025. The loaded miles of 50 weeks. Not a saving: nobody publishes what a driverless mile is sold for.`,
  ]);
  const bars = l =>
    h(
      'div.legs',
      l.road
        ? [
            ['driver', 'With a driver'],
            ['av', 'Without'],
          ].map(([k, name]) =>
            h(
              `div.${k}`,
              h('span', name),
              h(
                'div',
                { 'aria-hidden': 'true' },
                l.road[k].map(([kind, n]) =>
                  h(`i.${kind}`, { style: { width: `${Math.max(0.6, (100 * n) / longest)}%` } }),
                ),
              ),
              h('b', `${hours(total(l.road[k]))} h`),
            ),
          )
        : null,
    );
  const row = (l, i) =>
    h(
      `li.way.is-${l.fit}`,
      h('span.no', l.fit === 'go' ? String(i + 1) : ''),
      h(
        'div.place',
        h('b', l.name),
        h(
          'span',
          [
            loads(l),
            l.carriers.length
              ? `${l.carriers[0]}${l.carriers.length > 1 ? ` and ${l.carriers.length - 1} more` : ''}`
              : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      h(
        'label.far',
        h('input', {
          type: 'number',
          min: 1,
          max: 5000,
          inputmode: 'numeric',
          value: l.miles ?? '',
          'aria-label': `Miles from ${l.name}, one way`,
          onchange: e => {
            const n = Math.round(+e.target.value);
            if (n >= 1 && n <= 5000) miles.set(l.name, n);
            else miles.delete(l.name);
            page.show('lanes');
          },
        }),
        'miles',
      ),
      bars(l),
      h(
        'div.gets',
        l.need && l.fit === 'go' ? h('b', `${some(l.need.driver)} → ${some(l.need.av)} trucks`) : null,
        h('span', reason(l)),
      ),
    );
  put(
    body,
    h(
      'div.over',
      h(
        'div.verdict',
        h('small', 'Which loads should go driverless first?'),
        h(`h2.${v.good ? 'good' : 'bad'}`, icon(v.good ? 'check' : 'alert', 26), v.title),
        h('p', v.text),
      ),
      h(
        'div.row',
        go
          ? button('Ask for prices', () => ask(), {
              cls: 'primary',
              ico: 'download',
              title: 'A sheet with your routes, to send to carriers that run driverless trucks',
            })
          : null,
        button('Routes', () => table(), { ico: 'download', title: 'Every route as a spreadsheet' }),
      ),
    ),
    go
      ? h(
          'div.sums',
          tile(
            'Loads that can start',
            `${count(sum.loads)} a week`,
            `of ${count(sum.of)}, on ${go} of ${lanes.length} routes`,
          ),
          tile('Freight arrives', `${hours(sum.sooner)} h sooner`, 'on average, from the same departure'),
          tile('Trucks for these routes', `${sum.need.driver} → ${sum.need.av}`, 'with a driver, and without'),
          pay,
        )
      : null,
    h(
      'ol.ways',
      h('li.way.heads', { 'aria-hidden': 'true' }, h('span'), h('span', 'From'), h('span', 'One way'), h('span', 'From leaving to arriving'), h('span', 'Trucks it takes')), // prettier-ignore
      lanes.slice(0, SHOWN).map(row),
    ),
    h(
      'p.note',
      [
        lanes.length > SHOWN ? `The first ${SHOWN} of ${lanes.length} routes. The spreadsheet has all of them.` : '',
        sample
          ? 'Made-up routes. Your own file needs a column "From", and "Miles" if you have it.'
          : lanes.some(l => l.carriers.length)
            ? ''
            : 'The file has no column "From", so each carrier counts as one route.',
        `The striped part is the driver's rest: 10 hours after 11 at the wheel, and half an hour after 8. Trucks drive ${cfg.routeSpeed} mph with stops, and back empty.`,
      ]
        .filter(Boolean)
        .join(' '),
    ),
    go
      ? h(
          'div.split-answer',
          h(
            'section',
            h('h3', 'Trucks held past free time, %, as each route starts'),
            box,
            h(
              'p.note',
              `Your site in Set up: ${app.name().toLowerCase()}, ${cfg.doors} doors, ${cfg.crews ? `${cfg.crews} ${cfg.crews === 1 ? 'crew' : 'crews'}` : 'robots only'}. All other trucks keep their driver.`,
            ),
          ),
          h(
            'section.todo',
            h('h3', 'How to start'),
            h(
              'ol.plain',
              h(
                'li',
                h(
                  'div',
                  h('b', 'Ask two or three carriers for a price'),
                  h(
                    'span',
                    '"Ask for prices" makes a sheet with these routes, what your site offers, and eight things to ask.',
                  ),
                ),
              ),
              h(
                'li',
                h(
                  'div',
                  h(
                    'b',
                    v.full
                      ? 'Make the site like yours'
                      : takes.all
                        ? 'Your site takes all of them'
                        : `Get the site ready ${takes.routes ? `after the first ${takes.routes === 1 ? 'one' : takes.routes}` : 'first'}`,
                  ),
                  h(
                    'span',
                    v.full
                      ? 'Then this page can say how many routes it takes. Doors, stalls and crews are in Set up.'
                      : takes.all
                        ? `A day costs ${big(Math.abs(last.k.cost - steps[0].k.cost))} ${last.k.cost > steps[0].k.cost ? 'more here, for the people who connect the trailers and check the trucks. Set that against the price of the trip' : 'less here'}.`
                        : `With more of them it gets worse again: ${takes.why}.`,
                  ),
                  v.full
                    ? h(
                        'div',
                        button('Set up', () => app.mode('setup'), { cls: 'small', ico: 'tune' }),
                      )
                    : takes.all
                      ? null
                      : h(
                          'div',
                          button('What to change', () => app.answer('ready'), { cls: 'small', ico: 'target' }),
                        ),
                ),
              ),
              last.anyHour
                ? h(
                    'li',
                    h('div', h('b', 'Let them come at any hour'), h('span', 'Spread over day and night, they keep out of the way of the trucks with a driver, and a day costs less.')), // prettier-ignore
                  )
                : null,
              near.length
                ? h(
                    'li',
                    h(
                      'div',
                      h('b', `Keep the drivers on ${near.length === 1 ? 'the short route' : 'the short routes'}`),
                      h(
                        'span',
                        `${and(near.slice(0, 3).map(l => l.name))}${near.length > 3 ? ` and ${near.length - 3} more` : ''}.`,
                      ),
                    ),
                  )
                : null,
            ),
          ),
        )
      : null,
  );
  if (go)
    setTimeout(() => {
      if (!box.isConnected) return;
      const series = [{ name: 'Held', color: 'var(--glow)', values: steps.map(s => held(s.k)) }];
      box.append(
        lines(
          box,
          steps.map(s => s.routes),
          series,
          {
            xLabel: n => (n ? String(n) : 'none'),
            yLabel: v => `${whole(v)}%`,
            target: page.targets.held,
            targetName: 'Target',
          },
        ),
      );
    });

  function table() {
    saveFile(
      'routes.csv',
      csv([
        ['Order', 'From', 'Carriers', 'Miles', 'Loads a week', 'Hours with a driver', 'Hours without', 'Trucks with a driver', 'Trucks without', 'Driver pay in the miles, $ a year', 'Now'], // prettier-ignore
        ...lanes.map((l, i) => [
          l.fit === 'go' ? i + 1 : '',
          l.name,
          l.carriers.join(', '),
          l.miles ?? '',
          l.perWeek.toFixed(1),
          ...(l.road
            ? [total(l.road.driver).toFixed(1), total(l.road.av).toFixed(1), l.need.driver.toFixed(1), l.need.av.toFixed(1), whole(l.pay)] // prettier-ignore
            : ['', '', '', '', '']),
          reason(l),
        ]),
      ]),
      'text/csv',
    );
    app.say(`Saved: ${lanes.length} ${lanes.length === 1 ? 'route' : 'routes'}.`, 'good');
  }
  function ask() {
    saveFile(
      'price-request.html',
      priceRequest(sum, {
        cfg,
        sample,
        anyHour: last.anyHour,
        date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      }),
      'text/html',
    );
    app.say('Saved. Add your name and address, and send it to carriers that run driverless trucks.', 'good');
  }
}

// A sheet to send to carriers that run driverless trucks.
export function priceRequest(sum, { cfg, sample, anyHour, date }) {
  const shift = cfg.shiftHours === 24 ? 'day and night' : `from ${clock(cfg.shiftStart * 60)} to ${clock(((cfg.shiftStart + cfg.shiftHours) % 24) * 60)}`, // prettier-ignore
    row = (cells, tag = 'td') =>
      `<tr>${cells.map((x, i) => (i ? `<${tag}>${x}</${tag}>` : `<th>${x}</th>`)).join('')}</tr>`,
    freight = l =>
      [l.cold ? `${l.cold}% cold` : '', l.loose ? `${l.loose}% loose cases` : ''].filter(Boolean).join(', '),
    drop = cfg.avMode === 'drop';
  return paper(
    'Price request',
    `<style>ul{margin:0;padding-left:20px}.ask td:nth-last-child(-n+2){width:86px;border-left:1px solid #dfe3e7}</style>
<p class="sub">Request for prices${sample ? ', from made-up routes' : ''}. ${safe(date)}</p>
<h1>${safe(count(sum.loads))} loads a week for trucks without a driver</h1>
<p class="lead">We receive freight on ${safe(sum.go.length)} ${sum.go.length === 1 ? 'route' : 'routes'} that ${sum.go.length === 1 ? 'suits' : 'suit'} a driverless truck. Please fill in the last two columns, for the routes you can drive, and answer the questions below.</p>
<div class="box"><table class="ask"><thead>${row(['From', 'Miles', 'Loads a week', 'Booked now', 'Freight', 'Price a load', 'From when'], 'th')}</thead><tbody>
${sum.go
  .map(l =>
    row([
      safe(l.name),
      safe(count(l.miles)),
      safe(count(l.perWeek)),
      `${safe(clock(l.from))} to ${safe(clock(l.to))}`,
      `${safe(whole(l.pallets))} pallets${freight(l) ? `, ${safe(freight(l))}` : ''}`,
      '',
      '',
    ]),
  )
  .join('')}
</tbody></table></div>
<h2>What this site offers</h2>
<ul>
<li>${drop ? `The truck leaves its trailer in the yard and takes an empty one. ${cfg.arm ? 'It needs an arm that connects and disconnects the air and power lines, or tell us that you need a person for it.' : 'A person connects and disconnects the air and power lines.'}` : 'The truck backs into a door and waits until the trailer is empty.'}</li>
<li>${anyHour || cfg.autoGate ? 'Trucks can come at any hour.' : `People are at work ${safe(shift)}. Say what you would save if trucks could come at any hour.`} The slot follows the arrival time your truck sends.</li>
<li>A place where the truck is inspected before it returns to the road${cfg.pads > 1 ? `, for ${safe(cfg.pads)} trucks at a time` : ''}.</li>
<li>A person who answers day and night when a truck fails a check at the gate.</li>
</ul>
<h2>What we need to know</h2>
<ol>
<li>Which of these routes do you drive today with nobody in the cab? For the others, what is missing, and when will it be ready?</li>
<li>Does your truck drive from door to door, or does a person take over for the last miles? Who pays for that?</li>
<li>What weather stops you, how often did that happen in the last year, and what happens to the load then?</li>
<li>When a truck stops on the road, who comes, and how fast?</li>
<li>Who does the inspection before the trip, here and at the other end?</li>
<li>How does your truck prove who it is, and how does it send its arrival time?</li>
<li>Who is insured for what, on the road and in our yard?</li>
<li>What does the price depend on: loads a week, hours, length of the contract, freight on the way back?</li>
</ol>
<h2>To fill in</h2>
<table><tbody>${['Our company and site', 'Person to call', 'Please answer by'].map(x => row([x, '&nbsp;'])).join('')}</tbody></table>
<p class="note">Miles are one way. Loads a week and hours are from ${sample ? 'made-up trucks' : 'our receiving file'}. This is a request, not an order.</p>
<p class="note">Made with Handoff.</p>`,
  );
}
