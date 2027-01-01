// "Show me around": a walkthrough of the page itself. Each stop lights up one part and says what to do with it.
import { button, h, put } from './dom.js';

// go: what to open first. at: the part to light up; without one the card stands in the middle.
const STOPS = [
  {
    title: 'What this is for',
    text: 'Driverless trucks will arrive next to trucks with a driver. Handoff shows how the two blend at your site, how to manage them, and what the benefits are worth. Trucks come in on one side. Vans go out on the other.',
    go: a => a.mode('setup'),
  },
  {
    title: 'Start with a question',
    text: 'Pick what you want to find out. A site that suits the question is loaded for you.',
    at: '#setup-body',
    go: a => {
      a.mode('setup');
      a.step('ask');
    },
  },
  {
    title: 'Or start with a business',
    text: 'A grocer, a trucking company and a terminal operator. All three are made up, and each has a problem. Pick one, press "Get the answer", then see its case under "Make the case".',
    at: '#setup-body',
    go: a => {
      a.mode('setup');
      a.step('start');
    },
  },
  {
    title: 'Make it your site',
    text: 'Go through the steps to change trucks, doors, robots, security and costs. The 3D view follows. With "Your data" at the top you can load your own receiving file instead.',
    at: '#setup-tabs',
    go: a => {
      a.mode('setup');
      a.step('trucks');
    },
  },
  {
    title: 'Watch the day',
    text: 'Pause, change the speed, or jump to any minute on the bar. "Test it" throws a problem at the site. "Traffic", top right, colors the ground where trucks drive, stop and wait.',
    at: '#player',
    go: a => a.mode('live'),
  },
  {
    title: 'Read the numbers that matter',
    text: 'Green is on target, yellow is close and red is off. The tabs next to them show the reason. The button in the corner lets you choose other numbers.',
    at: '#dash',
    go: a => a.mode('live'),
  },
  {
    title: 'Look through a truck',
    text: 'Click any vehicle. Ride along, or open its camera or its laser. A panel says what it is doing, why, and what it is watching for.',
    at: '#truck',
    go: a => {
      a.mode('live');
      a.pick();
    },
  },
  {
    title: 'Get the answer',
    text: '"All answers" runs eight questions for your site and makes a report you can download. Three more are for the trucks you have now: what your gate log already says, who to call tonight, and which loads go driverless first.',
    at: '#improve-tabs',
    go: a => a.mode('improve'),
  },
  {
    title: 'Make the case',
    text: 'What to buy in which year, what it costs and when it pays back, next to doing nothing. Set how fast driverless trucks come, then print the business case. With several sites, it also says which one to get ready first. After a trial, it says if it worked.',
    at: '#case-tabs',
    go: a => a.mode('case'),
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

  const keys = e => {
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
        button(last ? 'Done' : 'Next', () => show(i + 1), { cls: 'small primary' }),
        last
          ? button(
              'Follow one load',
              () => {
                end();
                app.follow();
              },
              { cls: 'small', ico: 'route' },
            )
          : button('Close', end, { cls: 'small ghost' }),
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
