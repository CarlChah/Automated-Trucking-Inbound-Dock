// "Plan one day": which trucks will probably stay too long tomorrow, and which few to call the evening before.
import { askDay, sheet } from '../dayplan.js';
import { crewsAt } from '../config.js';
import { clock } from '../time.js';
import { paper, safe } from './brief.js';
import { dayDots } from './charts.js';
import { csv } from './csv.js';
import { button, h, icon, money, put, saveFile } from './dom.js';

const whole = v => String(Math.round(v)),
  WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'],
  past = free => (free % 60 ? `${whole(free)} minutes` : `${free / 60} ${free === 60 ? 'hour' : 'hours'}`),
  dateOf = (d, i, long) =>
    d.date
      ? new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', {
          weekday: long ? 'long' : 'short',
          month: long ? 'long' : 'short',
          day: 'numeric',
          ...(long ? { year: 'numeric' } : {}),
        })
      : `Sample day ${i + 1}`;
const and = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

// The day that is planned first: the next one in the file, or its busiest.
export function firstDay(days, today = new Date().toISOString().slice(0, 10)) {
  const next = days.findIndex(d => d.date && d.date >= today);
  if (next >= 0 || !days.some(d => d.date)) return Math.max(0, next);
  return days.reduce((b, d, i) => (d.trucks.length > days[b].trucks.length ? i : b), 0);
}

// The answer in a title and two sentences. slow: trucks that take too long at any hour
export function dayWords(r, { target, free, slow }) {
  const n = r.now.trucks.length,
    [now, then] = [r.now, r.after].map(x => Math.round(x.held)),
    good = (100 * r.now.held) / Math.max(1, n) <= target,
    calls = r.calls.length,
    sent = r.sent ?? 0, // of which to driverless trucks, over the fleet link
    way = [
      ...(calls - sent ? [`${calls - sent === 1 ? 'one call' : `${WORDS[calls - sent].toLowerCase()} calls`}`] : []),
      ...(sent ? [sent === 1 ? 'one message' : `${WORDS[sent].toLowerCase()} messages`] : []),
    ].join(' and ');
  return {
    good: good || (calls > 0 && (100 * r.after.held) / Math.max(1, n) <= target),
    title: calls
      ? `${now} of ${n} trucks will probably stay too long. ${way[0].toUpperCase()}${way.slice(1)} ${calls === 1 ? 'makes' : 'make'} it ${then}`
      : now
        ? `${now} of ${n} trucks will probably stay longer than ${past(free)}`
        : 'Probably nobody will stay too long',
    text: [
      calls
        ? `Too long is more than ${past(free)}. The day then costs ${money(r.saves)} less.`
        : r.full
          ? 'The site in Set up is too small for this day. Give it the doors, the crews and the hours of your own site first.'
          : good
            ? 'No call would make the day better.'
            : r.extra
              ? 'Moving single trucks does not help, but more hands do.'
              : 'Moving single trucks does not help. The day is too full, or it lacks people or doors.',
      slow.length
        ? `${slow.length === 1 ? 'One truck takes' : `${WORDS[slow.length] ?? slow.length} trucks take`} that long to unload at any hour.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

export async function dayPage(page) {
  const { app, body } = page,
    days = app.agenda(),
    source = app.source().split('|').slice(0, 2).join('|'),
    cfg = app.config();
  if (page.one?.source !== source) page.one = { source, i: firstDay(days), keep: new Set() };
  const run = page.run,
    { i, keep } = page.one,
    day = days[i],
    bar = h('i'),
    pick = h(
      'label.daypick',
      'Day',
      h(
        'select',
        {
          onchange: e => {
            page.one = { source, i: +e.target.value, keep: new Set() };
            page.show('day');
          },
        },
        days.map((d, k) => h('option', { value: k, selected: k === i }, `${dateOf(d, k)}, ${d.trucks.length} trucks`)),
      ),
    );
  const id = JSON.stringify([cfg, source, i, [...keep]]);
  let r = page.one.id === id ? page.one.found : null;
  if (!r) {
    put(
      body,
      h(
        'div.found',
        h('h2.asked', 'Plan one day'),
        h('div.progress', bar),
        h(
          'p.note',
          'Runs the day many times, with other trucks early, late or in trouble, and looks for the trucks to move.',
        ),
      ),
    );
    await new Promise(done => setTimeout(done));
    r = await askDay(day.trucks, cfg, { keep, ...page.steady(run, bar) });
    if (!r || page.run !== run) return;
    Object.assign(page.one, { id, found: r });
  }
  const other = [];
  if (r.extra)
    other.push(
      h(
        'li',
        h(
          'div',
          h('b', `Bring in one more crew from ${clock(r.extra.start * 60)} to ${clock(r.extra.start * 60 + 480)}`),
          h(
            'span',
            `${r.calls.length ? 'Without any call, trucks' : 'Trucks'} that stay too long: ${whole(r.extra.held)}. With the wages, the day costs ${money(Math.abs(r.extra.costs))} ${r.extra.costs > 0 ? 'more' : 'less'}.`,
          ),
        ),
      ),
    );
  const byLink = c => cfg.link && c.t.driverless;
  const plan = sheet(day.trucks, cfg, r.after.moves),
    slow = plan.rows.filter(x => !x.drops && x.end != null && x.end - x.start >= cfg.free),
    v = dayWords({ ...r, sent: r.calls.filter(byLink).length }, { target: page.targets.held, free: cfg.free, slow }),
    before = h('div.dayplot'),
    after = h('div.dayplot'),
    tries = n => `${Math.round(n * r.tries)} of ${r.tries}`;
  if (r.full)
    other.push(
      h(
        'li',
        h(
          'div',
          h('b', 'Make the site like yours'),
          h('span', app.dated() ? 'Your file has real times, so Handoff can find the crews and the gate time.' : 'Doors, stalls, crews and the hours they work are in Set up.'), // prettier-ignore
          h(
            'div',
            app.dated()
              ? button('Set the model up like my site', () => app.openMatch(), { cls: 'small', ico: 'check' })
              : button('Set up', () => app.mode('setup'), { cls: 'small', ico: 'tune' }),
          ),
        ),
      ),
    );
  if (slow.length)
    other.push(
      h(
        'li',
        h(
          'div',
          h('b', `Ask ${slow.length === 1 ? 'one truck' : `${slow.length} trucks`} to leave the trailer`),
          h(
            'span',
            `${and(slow.slice(0, 6).map(x => x.id))}${slow.length > 6 ? ` and ${slow.length - 6} more` : ''} ${slow.length === 1 ? 'takes' : 'take'} longer than ${past(cfg.free)} to unload. If the trailer cannot stay, agree on a longer time.`,
          ),
        ),
      ),
    );
  put(
    body,
    h(
      'div.over',
      h(
        'div.verdict',
        h('small', 'Plan one day'),
        h(`h2.${v.good ? 'good' : 'bad'}`, icon(v.good ? 'check' : 'alert', 26), v.title),
        h('p', v.text),
      ),
      h(
        'div.row',
        pick,
        button('Day sheet', () => print(), {
          cls: 'primary',
          ico: 'download',
          title: 'Every truck with its time, door and unloading, to print for the dock',
        }),
      ),
    ),
    h(
      'div.split-answer.oneday',
      h(
        'section',
        h('h3', r.calls.length ? 'As booked' : 'Every truck, by the hour it is booked'),
        h(
          'div.legend',
          h('span.k.leaves', 'Will probably leave in time'),
          h('span.k.either', 'Could go either way'),
          h('span.k.stays', 'Will probably stay too long'),
          r.calls.length ? h('span.k.called', 'To call') : null,
        ),
        before,
        r.calls.length ? [h('h3', `After the ${r.calls.length === 1 ? 'call' : 'calls'}`), after] : null,
        h(
          'p.note',
          `Each block is one truck. The fuller it is, the more often it stayed longer than ${past(cfg.free)} in ${r.tries} versions of this day.`,
        ),
      ),
      h(
        'section.todo',
        h('h3', r.calls.length ? (r.calls.every(byLink) ? 'Which trucks to move' : 'Who to call') : 'Calls'),
        r.calls.length
          ? h(
              'ol.plain.calls',
              r.calls.map(c =>
                h(
                  'li',
                  h(
                    'div',
                    h('b', `${c.t.carrier || 'Truck'} ${c.t.id}: from ${clock(c.from)} to ${clock(c.to)}`),
                    h(
                      'span',
                      `${byLink(c) ? 'No driver: it gets the new slot over the fleet link. ' : ''}Trucks that stay too long: ${whole(c.held)} after this ${byLink(c) ? 'message' : 'call'}. ${c.is < c.was - 0.2 ? `This one: ${tries(c.was)} tries, then ${tries(c.is)}.` : 'It makes room for the others.'}`,
                    ),
                    button(
                      'It cannot move',
                      () => {
                        page.one.keep = new Set([...keep, c.t.id]);
                        page.show('day');
                      },
                      { cls: 'small', title: 'Leaves this truck at its time and looks for another one' },
                    ),
                  ),
                ),
              ),
            )
          : other.length
            ? h('p.note', 'Nobody has to be called.')
            : h(
                'p.note',
                v.good
                  ? 'Nothing. Let it run.'
                  : 'Try "What can I fix for free?". It changes the bookings and the crews of every day.',
              ),
        h(
          'div.row',
          r.calls.length
            ? button('List of calls', () => calls(), {
                cls: 'small',
                ico: 'download',
                title: 'The trucks to call, with their old and new times',
              })
            : null,
          keep.size
            ? button(
                `Let ${keep.size === 1 ? 'the truck' : `all ${keep.size}`} move again`,
                () => {
                  page.one.keep = new Set();
                  page.show('day');
                },
                { cls: 'small' },
              )
            : null,
        ),
        h(
          'p.note',
          `${app.source() ? '' : 'These are sample trucks. Load your bookings for tomorrow under "Your data". '}Planned for the site in Set up: ${app.name().toLowerCase()}, ${cfg.doors} doors, ${cfg.crews ? `${cfg.crews} ${cfg.crews === 1 ? 'crew' : 'crews'}` : 'robots only'}. A carrier may say no, and a store may need its freight early.`,
        ),
      ),
      other.length
        ? h('section.todo', h('h3', r.calls.length ? 'Other ways' : 'What helps'), h('ol.plain', other))
        : null,
    ),
  );
  setTimeout(() => {
    if (!before.isConnected) return;
    const all = [...r.now.trucks, ...r.after.trucks].map(t => Math.floor(t.appt / 60)),
      span = [Math.min(...all), Math.max(...all)];
    before.append(dayDots(before, r.now.trucks, span, new Set(r.calls.map(c => c.t.id)), r.tries));
    if (r.calls.length) after.append(dayDots(after, r.after.trucks, span, new Set(r.calls.map(c => c.t.id)), r.tries));
  });

  function calls() {
    saveFile(
      'calls.csv',
      csv([
        ['Date', 'Truck or load ID', 'Carrier', 'Booked', 'New time'],
        ...r.calls.map(c => [day.date ?? dateOf(day, i), c.t.id, c.t.carrier ?? '', clock(c.from), clock(c.to)]),
      ]),
      'text/csv',
    );
    app.say(`Saved: ${r.calls.length} ${r.calls.length === 1 ? 'truck' : 'trucks'} to call.`, 'good');
  }
  function print() {
    saveFile(
      'day-sheet.html',
      daySheet({ r, byLink, plan, cfg, date: dateOf(day, i, true), sample: !app.source(), text: v }),
      'text/html',
    );
    app.say('Saved. Open it in a browser and print it for the dock.', 'good');
  }
}

const KINDS = { reefer: 'cold', floor: 'loose cases', dry: '' };

// The list for the dock office, with room to write down when each truck really came and left.
export function daySheet({ r, byLink = () => false, plan, cfg, date, sample, text }) {
  const chance = new Map(r.after.trucks.map(t => [t.id, t.chance])),
    pallets = plan.rows.reduce((a, x) => a + x.pallets, 0),
    crews = crewsAt(cfg),
    used = plan.busy
      .map((n, k) => [k, n])
      .filter(([k]) => plan.busy[k] || plan.rows.some(x => Math.floor(x.at / 60) === k)),
    row = (cells, tag = 'td') => `<tr>${cells.map(x => `<${tag}>${x}</${tag}>`).join('')}</tr>`;
  return paper(
    'Day sheet',
    `<style>.sheet{break-inside:auto}.sheet td,.sheet th{padding:.3em .7em .3em 0;white-space:nowrap}.sheet th:nth-last-child(-n+2),.sheet td:nth-last-child(-n+2){width:58px;border-left:1px solid #dfe3e7;padding-left:.5em}.sheet td:nth-child(3){white-space:normal}.hours td:first-child{font-weight:600}</style>
<p class="sub">Day sheet${sample ? ', from sample trucks' : ''}</p>
<h1>${safe(date)}</h1>
<p class="lead">${safe(plan.rows.length)} trucks with ${safe(pallets)} pallets. ${safe(text.title)}.</p>
${
  r.calls.length
    ? `<h2>Call first</h2><ul>${r.calls.map(c => `<li><b>${safe(c.t.carrier || 'Truck')} ${safe(c.t.id)}</b>: from ${clock(c.from)} to ${clock(c.to)}${byLink(c) ? ', over the fleet link' : ''}</li>`).join('')}</ul>`
    : ''
}
<h2>Hour by hour</h2>
<div class="box"><table class="hours"><thead>${row(['', ...used.map(([k]) => String(k).padStart(2, '0'))], 'th')}</thead><tbody>
${row(['Trucks booked', ...used.map(([k]) => plan.rows.filter(x => Math.floor(x.at / 60) === k).length || '')])}
${row(['Doors in use', ...used.map(([, n]) => n || '')])}
${row(['Crews at work', ...used.map(([k]) => crews[k] || '')])}
</tbody></table></div>
<h2>Trucks in the order they come</h2>
<table class="sheet"><thead>${row(['Time', 'Truck', 'Load', 'Door', 'Unload', 'Watch', 'Came', 'Left'], 'th')}</thead><tbody>
${plan.rows
  .map(x =>
    row([
      `<b>${clock(x.at)}</b>${x.moved ? ' *' : ''}`,
      `${safe(x.id)}${x.carrier ? ` <small>${safe(x.carrier)}</small>` : ''}`,
      `${safe(x.pallets)} pallets${KINDS[x.type] ? `, ${KINDS[x.type]}` : ''}${x.driverless ? '<small>, no driver</small>' : x.drops ? '<small>, leaves the trailer</small>' : ''}`,
      safe(x.door ?? ''),
      x.start == null ? '' : `${clock(x.start)} to ${clock(x.end)}`,
      chance.get(x.id) >= 0.6 ? '<b>Likely to stay too long</b>' : chance.get(x.id) >= 0.25 ? 'May stay too long' : '',
      '',
      '',
    ]),
  )
  .join('')}
</tbody></table>
<p class="note">Doors and unloading times are the plan when everybody comes on time. ${r.calls.length ? '* New time, after the call. ' : ''}Too long is more than ${safe(past(cfg.free))} on site, worked out from ${r.tries} simulated versions of the day. Write down when each truck came and left: Handoff reads that list the next time.</p>
<p class="note">Made with Handoff.</p>`,
  );
}
