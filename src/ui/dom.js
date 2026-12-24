// Small helpers for building the page. Text always goes in as text, never as markup.
const NS = 'http://www.w3.org/2000/svg';
function fill(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false || (k === 'disabled' && !v)) continue; // an empty disabled="" would still switch a control off
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && typeof v === 'boolean') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter(x => x != null && x !== false));
  return el;
}

const split = (a, k) =>
  a && typeof a === 'object' && !(a instanceof Node) && !Array.isArray(a) ? [a, k] : [{}, [a, ...k]];
export function h(tag, ...args) {
  const [name, ...cls] = tag.split('.'),
    [attrs, kids] = split(args[0], args.slice(1)),
    el = document.createElement(name);
  if (cls.length) el.className = cls.join(' ');
  return fill(el, attrs, kids);
}

export function s(tag, ...args) {
  const [name, ...cls] = tag.split('.'),
    [attrs, kids] = split(args[0], args.slice(1)),
    el = document.createElementNS(NS, name);
  if (cls.length) el.setAttribute('class', cls.join(' '));
  return fill(el, attrs, kids);
}

export const put = (el, ...kids) => {
  el.replaceChildren(...kids.flat(3).filter(x => x != null && x !== false));
  return el;
};

// Brings the chosen tab into view when the row is wider than the screen.
export const showTab = row => {
  const tab = row.querySelector('[aria-selected="true"]');
  if (tab) row.scrollLeft += tab.getBoundingClientRect().left - row.getBoundingClientRect().left - 40;
};

export const $ = id => document.getElementById(id);

export const minutes = m =>
  m == null
    ? '–'
    : m < 100
      ? `${Math.round(m)} min`
      : `${Math.floor(Math.round(m) / 60)} h ${String(Math.round(m) % 60).padStart(2, '0')}`;
export const money = v => (v == null ? '–' : `$${Math.round(v).toLocaleString('en-US')}`);
export const percent = v => (v == null ? '–' : `${Math.round(v)}%`);
export const count = v => (v == null ? '–' : Math.round(v).toLocaleString('en-US'));

// Line icons on a 24 grid.
const PATHS = {
  van: 'M2 17V6.500h11.500l5 4.500 3 1.500V17h-2.200M2 17h2.500M8.500 17h6.500M13.500 6.500V11h5M6.500 18.800a1.900 1.900 0 1 0 0-.01M17 18.800a1.900 1.900 0 1 0 0-.01',
  sort: 'M4 6h6l4 6h6M4 18h6l4-6M17 9l3 3-3 3',
  truck: 'M2 7h11v9H2zM13 10h4l4 3v3h-8M6 18.5a1.8 1.8 0 1 0 0-.01M17 18.5a1.8 1.8 0 1 0 0-.01',
  driverless:
    'M2 8h11v8H2zM13 9h3.5l4.5 4v3h-8M6 18.5a1.8 1.8 0 1 0 0-.01M17 18.5a1.8 1.8 0 1 0 0-.01M13 5.5h4M15 5.5V9M11 3.4a6 6 0 0 1 8 0',
  yard: 'M3 20V6M9 20V6M15 20V6M21 20V6M3 20h18',
  gate: 'M4 21V8a8 8 0 0 1 16 0v13M4 13h16M8 21v-4M16 21v-4',
  robot: 'M7 9h10v8H7zM12 9V5M9.5 12.5h.01M14.5 12.5h.01M4 12v3M20 12v3M9 17v3M15 17v3M12 4.5v-.01',
  person: 'M12 8.5a3.2 3.2 0 1 0 0-.01M5.5 20c.6-4 3-6 6.5-6s5.900 2 6.500 6',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2',
  moon: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  rain: 'M7 15a4.500 4.500 0 0 1 .6-8.900A5.500 5.500 0 0 1 18 8a3.500 3.500 0 0 1-.5 7M8 18l-1 3M12.500 18l-1 3M17 18l-1 3',
  fog: 'M4 8h16M3 12h13M6 16h15M4 20h12',
  snow: 'M12 2v20M3.500 7l17 10M20.500 7l-17 10M12 5l-2-2M12 5l2-2M12 19l-2 2M12 19l2 2',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  play: 'M7 4.500v15l12-7.500z',
  pause: 'M7 5v14M17 5v14',
  next: 'M5 5v14l9-7zM18 5v14',
  back: 'M19 5v14l-9-7zM6 5v14',
  shield: 'M12 2.500l8 3v6c0 5-3.400 8.600-8 10-4.600-1.400-8-5-8-10v-6zM8.500 12l2.500 2.500 4.500-5',
  bolt: 'M13 2L5 13.500h6L10 22l9-12h-6z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  share:
    'M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5.500a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 18.500a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8.600 10.600l6.800-3.700M8.600 13.400l6.800 3.700',
  close: 'M5 5l14 14M19 5L5 19',
  both: 'M12 3v18M4 6h5M4 18h5M4 6v12M15 6h5v12h-5',
  heat: 'M3 20h18M5 16v-4M9.700 16V6M14.300 16V9M19 16v-3',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.600 2.300c-.8.4-1.100.9-1.100 1.700M12 17v.01',
  check: 'M4.500 12.500l5 5 10-11',
  alert: 'M12 3L2 20.500h20zM12 10v5M12 17.800v.01',
  route: 'M6 19a2 2 0 1 0 0-.01M18 5a2 2 0 1 0 0-.01M8 19h7a3.500 3.500 0 0 0 0-7H9a3.500 3.500 0 0 1 0-7h7',
  box: 'M3 7.500l9-4.500 9 4.500v9L12 21l-9-4.500zM3 7.500l9 4.500 9-4.500M12 12v9',
  cold: 'M12 2v20M3.500 7l17 10M20.500 7l-17 10',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  roof: 'M3 11l9-6 9 6M5 10v9h14v-9',
  detail: 'M7 4h10l4 5-9 11L3 9zM3 9h18M9.5 9L12 20l2.5-11L12 4z',
  tune: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 7a2 2 0 1 0 0-.01M10 17a2 2 0 1 0 0-.01',
  doors: 'M4 20V5h16v15M8 20v-9h8v9M8 14h8M8 17h8',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 12v.01',
  down: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  eye: 'M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
};

export const icon = (name, size = 18) =>
  s(
    'svg.icon',
    { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' },
    s('path', { d: PATHS[name] ?? '' }),
  );
export const button = (text, onclick, { cls = '', ico, title, pressed, disabled } = {}) =>
  h(
    `button.btn${cls ? `.${cls}` : ''}`,
    {
      type: 'button',
      onclick,
      title,
      'aria-label': text ? null : title,
      'aria-pressed': pressed == null ? null : String(pressed),
      disabled: !!disabled,
    },
    ico && icon(ico),
    text,
  );

let stack = null; // kept here, because a new dialog clears what the last one held
export function toast(text, kind = 'info') {
  ($('dialog').open ? $('dialog') : document.body).append((stack ??= $('toasts')));
  const el = h(`div.toast.${kind}`, { role: 'status' }, text);
  for (const old of [...stack.children]) if (old.textContent === text) old.remove(); // say the same thing once
  stack.append(el);
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4800);
}

export function saveFile(name, data, type) {
  // `window.saveFile` lets a host page save files its own way
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (window.saveFile) return window.saveFile(name, blob);
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const store = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(`dock.${k}`));
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`dock.${k}`, JSON.stringify(v));
    } catch {
      /* private window or sandbox: settings last until the page closes */
    }
  },
};
