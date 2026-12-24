// Dialogs: the client's own data, the fleet link and the signed message of one truck.
import { CHECKS } from '../config.js';
import {
  FIELDS,
  MAX_SITES,
  buildDays,
  busiestDay,
  companyIn,
  guessColumns,
  need,
  readTable,
  sitesIn,
  templateCsv,
  templateXlsx,
  typicalDay,
  workdays,
} from '../data.js';
import { canMatch, sampleWeek } from '../match.js';
import { sampleCompany } from '../sites.js';
import { SITE_ID } from '../link/fleet.js';
import { read } from '../link/protocol.js';
import { matchWords } from './brief.js';
import { spread } from './charts.js';
import { $, button, count, h, icon, put, saveFile, toast } from './dom.js';

export function dialog(title, sub, ...kids) {
  const box = $('dialog');
  put(
    box,
    h(
      'header',
      h('div', h('h2', title), sub && h('p', sub)),
      button('', () => box.close(), { ico: 'close', title: 'Close', cls: 'ghost' }),
    ),
    h('div.dialog-body', kids),
  );
  if (!box.open) box.showModal();
  return box;
}

export const closeDialog = () => $('dialog').close();
const day = d =>
  d.date
    ? new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    : 'Your day';

/* ---------- your data ---------- */
export function dataDialog({ data, sample, cfg, use, clear }) {
  let table = data?.table ?? null,
    map = data?.map ?? {},
    name = data?.name ?? '',
    error = '',
    pick = data?.pick ?? 'typical',
    site = null; // one of several sites in the file, or null for all of them
  const body = h('div.data'),
    input = h('input', {
      type: 'file',
      accept: '.csv,.txt,.xlsx',
      hidden: true,
      onchange: () => {
        if (input.files[0]) load(input.files[0]);
        input.value = '';
      },
    });
  async function load(file) {
    error = '';
    try {
      if (file.size > 20e6) throw new Error('The file is larger than 20 MB. Send fewer days.');
      table = await readTable(file.name, await file.arrayBuffer());
      map = guessColumns(table.headers, table.rows);
      name = file.name;
      site = null;
    } catch (e) {
      table = null;
      error = e.message;
    }
    draw();
  }

  const templates = () =>
    h(
      'div.row',
      button(
        'Excel template',
        () =>
          saveFile(
            'receiving-template.xlsx',
            templateXlsx(sample()),
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          ),
        { ico: 'down', cls: 'small' },
      ),
      button('CSV template', () => saveFile('receiving-template.csv', templateCsv(sample()), 'text/csv'), {
        ico: 'down',
        cls: 'small',
      }),
    );
  const needs = () =>
    h(
      'div.needs',
      h('h3', 'What the file needs'),
      h(
        'p.note',
        'One row per truck, one header row. CSV or Excel, up to a year and 150 trucks a day. The file stays in this browser.',
      ),
      h(
        'table',
        h(
          'thead',
          h(
            'tr',
            ['Column', '', 'What to enter', 'Example'].map(x => h('th', x)),
          ),
        ),
        h(
          'tbody',
          FIELDS.map(f =>
            h(
              'tr',
              h('td', h('b', f.label)),
              h('td', h(`span.tag${f.required ? '.must' : ''}`, need(f))),
              h('td', f.what),
              h('td', h('code', f.example)),
            ),
          ),
        ),
      ),
      templates(),
    );
  function result() {
    const sites = sitesIn(table, map);
    if (!sites.some(s => s.name === site)) site = null;
    const all = sites.length > 1 && site == null,
      r = buildDays(table, map, site),
      out = [
        h(
          'div.row.file',
          icon('box'),
          h('b', name),
          h('span.note', `${count(table.rows.length)} rows`),
          button('Choose another file', () => input.click(), { cls: 'small' }),
        ),
      ];
    out.push(
      h('h3', 'Columns'),
      h(
        'div.maps',
        FIELDS.map(f =>
          h(
            'label',
            h('span', f.label, f.required && map.arrived == null && h('i', ' required')),
            h(
              'select',
              {
                onchange: e => {
                  map = { ...map };
                  if (e.target.value === '') delete map[f.key];
                  else map[f.key] = +e.target.value;
                  draw();
                },
              },
              h('option', { value: '' }, 'Not in the file'),
              table.headers.map((x, i) =>
                h('option', { value: String(i), selected: map[f.key] === i }, x || `Column ${i + 1}`),
              ),
            ),
          ),
        ),
      ),
    );
    if (r.problems.length)
      out.push(
        h(
          'div.issues',
          h(
            'b',
            icon('alert', 16),
            r.used
              ? `${r.skipped === 1 ? '1 row was' : `${r.skipped} rows were`} left out. The rest can be used.`
              : 'The file cannot be used yet.',
          ),
          h(
            'ul',
            r.problems.slice(0, 8).map(p => h('li', p)),
          ),
          r.problems.length > 8 && h('p.note', `And ${r.problems.length - 8} more.`),
        ),
      );
    if (r.notes.length)
      out.push(
        h(
          'ul.notes',
          r.notes.map(n => h('li', n)),
        ),
      );
    if (sites.length) out.push(...choose(sites));
    if (all) out.push(...company(sites));
    else if (r.days.length) {
      const t = typicalDay(r.days),
        b = busiestDay(r.days),
        many = r.days.length > 1,
        quiet = r.days.length - workdays(r.days).length,
        top = Math.max(...r.days.map(d => d.pallets));
      if (pick !== 'typical' && pick !== 'busiest' && !r.days[pick]) pick = 'typical';
      const chosen = pick === 'typical' ? t : pick === 'busiest' ? b : r.days[pick],
        card = (key, title, d) =>
          h(
            'button.tile',
            {
              type: 'button',
              'aria-pressed': String(pick === key),
              onclick: () => {
                pick = key;
                draw();
              },
            },
            h('span', h('b', title), h('small', `${day(d)}: ${d.trucks.length} trucks, ${count(d.pallets)} pallets`)),
          );
      out.push(
        h('h3', many ? `${r.days.length} days found. Which one do you want to watch?` : 'Ready'),
        many
          ? h('div.tiles.two', card('typical', 'A typical day', t), card('busiest', 'The busiest day', b))
          : h('p', `${chosen.trucks.length} trucks with ${count(chosen.pallets)} pallets.`),
        many &&
          h(
            `div.days${r.days.length > 80 ? '.many' : ''}`,
            r.days.map((d, i) =>
              h(
                'button',
                {
                  type: 'button',
                  title: `${day(d)}: ${d.trucks.length} trucks, ${count(d.pallets)} pallets`,
                  'aria-label': day(d),
                  'aria-pressed': String(d === chosen),
                  onclick: () => {
                    pick = i;
                    draw();
                  },
                },
                h('i', { style: { height: `${Math.max(6, (d.pallets / top) * 100)}%` } }),
              ),
            ),
          ),
        quiet > 0 &&
          h(
            'p.note',
            `${quiet} ${quiet === 1 ? 'day has' : 'days have'} less than half of the usual trucks, such as a weekend. Handoff plans without ${quiet === 1 ? 'it' : 'them'}.`,
          ),
        h(
          'div.row.end',
          canMatch(r.days) &&
            h('p.note', 'This file says when trucks came and left. The next step checks the model against that.'),
          button(
            canMatch(r.days) ? 'Use it and check the model' : 'Use this data',
            () => {
              closeDialog();
              use({ table, map, name, pick, days: r.days, day: chosen, madeUp: !!table.madeUp });
            },
            { cls: 'primary', ico: 'check' },
          ),
        ),
      );
    }
    return out;
  }

  // Several sites in one file: all of them, or one to look at.
  const choose = sites => [
    h('h3', `${sites.length} sites found`),
    h(
      'div.chips',
      [null, ...sites.map(s => s.name)].map(name =>
        h(
          'button.chip',
          {
            type: 'button',
            'aria-pressed': String(site === name),
            onclick: () => {
              site = name;
              pick = 'typical';
              draw();
            },
          },
          name ?? 'All of them',
        ),
      ),
    ),
  ];
  function company(sites) {
    const found = companyIn(table, map);
    if (!found) return [h('p.note', 'Only one of them has rows that can be used.')];
    const usual = s => Math.round(s.days.reduce((a, d) => a + d.trucks.length, 0) / s.days.length);
    return [
      h(
        'p',
        `${found.sites.map(s => `${s.name}: ${usual(s)} trucks a day`).join('. ')}.`,
        sites.length > MAX_SITES ? ` Only the ${MAX_SITES} busiest are compared.` : '',
      ),
      h(
        'div.row.end',
        h('p.note', 'Works out a plan for every site, and which one to get ready first.'),
        button(
          'Which site first?',
          () => {
            closeDialog();
            use({ ...found, table, map, name, madeUp: !!table.madeUp, compare: true });
          },
          { cls: 'primary', ico: 'target' },
        ),
      ),
    ];
  }

  function draw() {
    put(
      body,
      ...(table
        ? result()
        : [
            h(
              'div.drop',
              {
                role: 'button',
                tabindex: '0',
                onclick: () => input.click(),
                onkeydown: e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    input.click();
                  }
                },
              },
              icon('upload', 30),
              h('b', 'Drop your receiving file here, or click to choose it'),
              h('span', 'CSV or Excel'),
            ),
            h(
              'p.note.try',
              'No file at hand? ',
              h(
                'button.link',
                {
                  type: 'button',
                  onclick: () => {
                    table = sampleWeek(cfg());
                    map = guessColumns(table.headers, table.rows);
                    name = table.name;
                    pick = 'typical';
                    draw();
                  },
                },
                'Try a made-up week at a busy site',
              ),
              ' or ',
              h(
                'button.link',
                {
                  type: 'button',
                  onclick: () => {
                    table = sampleCompany(cfg());
                    map = guessColumns(table.headers, table.rows);
                    name = table.name;
                    site = null;
                    draw();
                  },
                },
                'a made-up company with five sites',
              ),
            ),
            error && h('div.issues', h('b', icon('alert', 16), error)),
            needs(),
          ]),
      input,
      data &&
        h(
          'div.row.end',
          button(
            'Go back to sample trucks',
            () => {
              clear();
              closeDialog();
            },
            { cls: 'small' },
          ),
        ),
    );
  }
  const box = dialog('Your receiving data', 'Run the site on your own trucks.', body);
  body.ondragover = e => {
    e.preventDefault();
    body.classList.add('over');
  };
  body.ondragleave = () => body.classList.remove('over');
  body.ondrop = e => {
    e.preventDefault();
    body.classList.remove('over');
    if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
  };
  draw();
  return box;
}

/* ---------- does the model behave like the site? ---------- */
// find(onStep) → what matchSite found. use(m, next): next is 'case' or nothing
export function matchDialog({ find, use }) {
  const bar = h('i'),
    body = h(
      'div.match',
      h(
        'p.note',
        'Trying numbers of crews, speeds and gate times until the trucks in the model spend as long on site as yours did…',
      ),
      h('div.progress', bar),
    ),
    box = dialog(
      'Does the model behave like your site?',
      'The times in your file against the times in the model.',
      body,
    );
  const open = () => box.open && body.isConnected;
  find(part => {
    bar.style.width = `${Math.max(3, part * 100)}%`;
    return open();
  }).then(m => {
    if (!m || !open()) return;
    const w = matchWords(m),
      f = m.found,
      hour = v => `${String(v % 24).padStart(2, '0')}:00`,
      chart = h('div.fill.spread', { title: 'Time on site, in your file and in the model' }),
      fact = (value, name) => h('div', h('b', value), h('span', name)),
      done = next => () => {
        closeDialog();
        use(m, next);
      };
    put(
      body,
      h(`h2.${w.good ? 'good' : 'bad'}`, icon(w.good ? 'check' : 'alert', 24), w.title),
      h('p', w.text),
      h(
        'div.case-title',
        h('h3', 'Time on site, % of trucks'),
        h('p.note', h('i.real'), 'your file', h('i.model'), 'the model'),
      ),
      chart,
      h('h3', 'What it found'),
      h(
        'div.learned',
        fact(f.crews, f.crews === 1 ? 'unloading crew' : 'unloading crews'),
        fact(f.rate, 'pallets an hour each'),
        fact(`${f.gateManual} min`, 'at the gate'),
        fact(
          f.shiftHours === 24 ? 'Day and night' : `${hour(f.shiftStart)} to ${hour(f.shiftStart + f.shiftHours)}`,
          'at work',
        ),
        f.dropShare == null ? null : fact(`${f.dropShare}%`, 'of trailers dropped'),
      ),
      h(
        'p.note',
        w.good
          ? 'Different teams can give the same times, so check these numbers with the people at the site. Doors and stalls are the ones you set.'
          : 'Something at your site is not in the model, or the doors and stalls are not yours yet. Set those first, then check again under "Start from".',
      ),
      h(
        'div.row.end',
        button('Keep my own set-up', closeDialog, { cls: 'small' }),
        button('Use it as my site', done(), { cls: 'small' }),
        button('Use it and make the case', done('case'), { cls: 'primary', ico: 'route' }),
      ),
    );
    put(
      chart,
      spread(chart, m.chart.step, [
        { name: 'Your file', color: 'var(--driver)', values: m.chart.real },
        { name: 'The model', color: 'var(--av)', values: m.chart.model },
      ]),
    );
  });
}

/* ---------- passing a set-up on ---------- */
export function shareDialog({ code, url, figures, open }) {
  const text = url ?? code,
    what = url ? 'link' : 'code',
    field = h('input.code', {
      type: 'text',
      placeholder: 'Paste a code or a link',
      'aria-label': 'A code or link from someone else',
    });
  const use = () => {
    if (open(field.value)) {
      closeDialog();
      toast('Set-up loaded.', 'good');
    } else toast('That is not a set-up code.', 'bad');
  };
  dialog(
    figures ? 'Share this case' : 'Share this set-up',
    `Your settings${figures ? ' and prices' : ''} go with it. Your data does not.`,
    h(
      'div',
      h('h3', `${url ? 'A link to' : 'A code for'} this ${figures ? 'case' : 'set-up'}`),
      h('pre.wrap', text),
      h(
        'div.row',
        button(
          `Copy the ${what}`,
          async () => {
            try {
              await navigator.clipboard.writeText(text);
              toast(`The ${what} is copied.`, 'good');
            } catch {
              toast(`Select the ${what} above and copy it.`);
            }
          },
          { ico: 'share', cls: 'primary' },
        ),
      ),
      h('h3', 'Open one from someone else'),
      h('div.row', field, button('Open', use)),
    ),
  );
}

/* ---------- one truck's signed message ---------- */
export function messageDialog(u, r) {
  const t = read(r.token),
    cred = read(t.payload.credential),
    { credential, ...said } = t.payload,
    code = o => h('pre', JSON.stringify(o, null, 2));
  dialog(
    `${u.id} at the gate`,
    'This message was really signed and checked in your browser. The fleet that sends it is simulated.',
    h(
      'div.message',
      h(
        'div',
        h('h3', 'What the truck says'),
        code(said),
        h('h3', 'Signature, ES256'),
        h('pre.wrap', r.token.split('.')[2]),
      ),
      h(
        'div',
        h('h3', 'Who vouches for it'),
        code({
          fleet: cred.payload.iss,
          truck: cred.payload.sub,
          key: 'P-256',
          expires: new Date(cred.payload.exp * 1000).toISOString().slice(0, 10),
        }),
        h('h3', 'What the site decides'),
        h(
          'div.checks',
          r.checks.map(c =>
            h(
              `div.${c.ok ? 'ok' : 'no'}`,
              icon(c.ok ? 'check' : 'close', 15),
              h('span', h('b', CHECKS[c.key].name), h('small', c.why)),
            ),
          ),
        ),
        r.pass
          ? [h('h3', 'Gate pass, valid 10 minutes, used once'), code(read(r.pass).payload)]
          : h('p.issues', 'No pass is issued. A person looks at the truck from a distance.'),
      ),
    ),
  );
}

/* ---------- how a real fleet connects ---------- */
export function linkDialog() {
  const step = (n, title, text, ...more) =>
    h('div.step', h('i', String(n)), h('div', h('b', title), h('p', text), more));
  dialog(
    'Fleet link',
    'How a fleet of driverless trucks connects to this site. The fleet on screen is simulated, and no real company is connected.',
    h(
      'div.steps',
      step(
        1,
        'Trust',
        'The fleet gives the site its public key once. Each truck makes its own key, and the fleet signs a short-lived credential for it. Private keys never leave the truck.',
      ),
      step(
        2,
        'Plan',
        'The truck books a load, then shares its arrival time 45 minutes out. The site confirms the slot or asks for a later one, so the truck waits on the road and not in the yard.',
      ),
      step(
        3,
        'Arrive',
        'At the gate the truck sends one signed message. The site checks identity, freshness, booking, route, seal and truck health.',
        h(
          'pre',
          `POST /v1/arrivals\n{ "aud": "${SITE_ID}", "load": "LD-204417", "trailer": "TL-58213",\n  "route": { "offRoute": 34, "toGate": 24 },\n  "seal": { "id": "SL-771203", "closed": true },\n  "health": { "software": "drive-8.5", "faults": [] } }`,
        ),
      ),
      step(
        4,
        'Enter',
        'If every check passes, the truck gets a pass for the gate and one door. It works once and expires in ten minutes. If a check fails, the truck goes to a holding bay and a person decides.',
      ),
    ),
    h(
      'p.note',
      'The full description, the message fields and a reference server are in the repository, under docs and server.',
    ),
  );
}
