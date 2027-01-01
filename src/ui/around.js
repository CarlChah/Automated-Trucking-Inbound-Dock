// "Show me around": a walkthrough of the page itself. Each stop lights up one part and says what to do with it.
import { button, h, put } from './dom.js';

// go: what to open first. at: the part to light up; without one the card stands in the middle.
// The stops follow the purpose: how the two kinds of trucks blend, how to manage them, and what it is worth.
const STOPS = [
  {
    title: 'Two kinds of trucks, one site',
    text: 'Blue cabs have a driver. White ones drive themselves. They share the gate, the yard and the doors, and Handoff shows what that does to your day.',
    at: '#stage',
    go: a => {
      a.mode('setup');
      a.step('trucks');
      a.look('doors');
    },
  },
  {
    title: 'Set the mix',
    text: 'How many trucks come in a day, and how many of them have no driver. Move a slider: the panel over the site compares how long both kinds stay.',
    at: '#setup-body .group',
    go: a => {
      a.mode('setup');
      a.step('trucks');
    },
  },
  {
    title: 'Make it your site',
    text: 'Start from a ready-made site, or from one of three made-up businesses with a problem. The other tabs change doors, people, robots and costs. "Your data", top right, loads your own trucks.',
    at: '#setup',
    go: a => {
      a.mode('setup');
      a.step('start');
    },
  },
  {
    title: 'Watch them share a day',
    text: 'On the bar, blue marks arrive with a driver and green ones without. Pause, change the speed or jump to any minute. "Test it" throws a problem at the site.',
    at: '#player',
    go: a => {
      a.mode('live');
      a.at(8.7 * 60);
    },
  },
  {
    title: 'Manage both together',
    text: 'Green is on target, yellow is close, red is off. "On the way" shows who comes next. "What to fix" names the change that helps most.',
    at: '#dash',
    go: a => {
      a.mode('live');
      a.at(14 * 60);
    },
  },
  {
    title: 'Ask a truck what it is doing',
    text: 'Click any vehicle to follow it. A driverless one also shows what its camera and its laser see, what it is doing, and why.',
    at: '#truck',
    go: a => {
      a.mode('live');
      a.pick();
    },
  },
  {
    title: 'Get your answer',
    text: 'One tab for each question, and a report with all of them. Three more work on the trucks you have now: what your gate log says, who to call tonight, and which loads go driverless first.',
    at: '#improve-tabs',
    go: a => a.mode('improve'),
  },
  {
    title: 'Build the business case',
    text: 'What to buy in which year, when it pays back and what could go wrong, next to keeping the site as it is. Say how fast driverless trucks come, then print it.',
    at: '#case-tabs',
    go: a => a.mode('case'),
  },
  {
    title: 'Now it is your turn',
    text: 'Start with what you want to find out, or make the site like yours first. "Show me around" brings this back.',
    go: a => a.mode('setup'),
  },
];

export function lookAround(app) {
  let i = 0;
  const ring = h('div.ring'),
    card = h('section.stop', { role: 'dialog', 'aria-label': 'Show me around', tabindex: '-1' }),
    box = h('div.around', ring, card);
  document.body.append(box);
  const place = () => {
    const el = STOPS[i].at && document.querySelector(STOPS[i].at),
      r = el?.getBoundingClientRect(),
      W = innerWidth,
      H = innerHeight,
      w = card.offsetWidth,
      t = card.offsetHeight,
      gap = 14;
    ring.classList.toggle('none', !r?.width);
    if (!r?.width) {
      card.style.transform = `translate(${(W - w) / 2}px,${(H - t) / 2}px)`;
      return;
    }
    const x0 = Math.max(6, r.left - 6),
      y0 = Math.max(6, r.top - 6),
      x1 = Math.min(W - 6, r.right + 6),
      y1 = Math.min(H - 6, r.bottom + 6);
    Object.assign(ring.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
    const below = y1 + gap + t < H,
      above = y0 - gap - t > 0,
      side = x0 - gap - w > 0,
      y = below ? y1 + gap : above ? y0 - gap - t : Math.max(8, Math.min(H - t - 8, y0)),
      x = !below && !above && side ? x0 - gap - w : Math.max(8, Math.min(W - w - 8, x0 + 12));
    card.style.transform = `translate(${x}px,${y}px)`;
  };

  const end = () => {
    removeEventListener('resize', place);
    removeEventListener('keydown', keys, true);
    clearInterval(tick);
    box.remove();
    app.done();
  };

  const leave = then => {
    end();
    then();
  };

  const keys = e => {
    if (e.key !== 'Escape' && e.target.closest?.('input,select')) return; // the slider it lights up can be used
    if (e.key === 'Escape') end();
    else if (e.key === 'ArrowRight') show(i + 1);
    else if (e.key === 'ArrowLeft') show(i - 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const show = n => {
    if (n < 0) return;
    if (n >= STOPS.length) {
      end();
      return;
    }
    i = n;
    const s = STOPS[i],
      last = i === STOPS.length - 1;
    s.go(app);
    put(
      card,
      h(
        'div.dots',
        STOPS.map((x, k) =>
          h(`button${k < i ? '.done' : ''}`, {
            type: 'button',
            title: x.title,
            'aria-label': x.title,
            'aria-current': k === i ? 'step' : null,
            onclick: () => show(k),
          }),
        ),
      ),
      h('small', `Step ${i + 1} of ${STOPS.length}`),
      h('h2', s.title),
      h('p', s.text),
      h(
        'div.row',
        button('Back', () => show(i - 1), { cls: 'small', disabled: !i }),
        last
          ? [
              button('Pick a question', () => leave(app.questions), { cls: 'small primary' }),
              button('Set up my site', () => leave(app.site), { cls: 'small' }),
            ]
          : button('Next', () => show(i + 1), { cls: 'small primary' }),
        button('Close', end, { cls: 'small ghost' }),
      ),
    );
    place();
    card.focus({ preventScroll: true });
  };
  const tick = setInterval(place, 250);
  addEventListener('resize', place);
  addEventListener('keydown', keys, true);
  show(0);
  return { end, show };
}
