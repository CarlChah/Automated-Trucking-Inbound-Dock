// The opening screen: what Handoff is for next to the questions it answers, over the site with both kinds of trucks on it.
import { QUESTIONS } from '../answers.js';
import { button, h, icon } from './dom.js';

// questions that are answered on a page of their own
export const PAGES = {
  case: 'Is it worth the money?',
  lanes: 'Which loads go driverless first?',
};
const named = key => PAGES[key] ?? QUESTIONS[key].name;

// The three parts of the purpose. The first question of each leads, with what it tells you.
export const PARTS = [
  {
    name: 'How they blend',
    lead: 'ready',
    text: 'How many it can take next to your drivers, and what to change first.',
    more: ['lanes', 'route'],
  },
  {
    name: 'How to manage both',
    lead: 'jam',
    text: 'They keep more room and stop for people. Does that hold up your drivers?',
    more: ['grow', 'bad'],
  },
  {
    name: 'What it is worth',
    lead: 'case',
    text: 'What to buy over five years, when it pays back, what could go wrong.',
    more: ['free', 'best'],
  },
];

// leave: what the button out of here says. seen: the visitor has been on the walkthrough, so it no longer comes first.
// around: starts the walkthrough. ask: answers a question. → { end }
export function welcome({ leave, seen, around, ask, done }) {
  const behind = [...document.body.children].filter(el => !el.inert); // out of reach for the keyboard until this closes
  const end = then => {
    for (const el of behind) el.inert = false;
    document.body.classList.remove('greeting');
    box.remove();
    done();
    then?.();
  };
  const go = (key, cls, ...kids) =>
    h(`button.${cls}`, { type: 'button', onclick: () => end(() => ask(key)) }, h('b', named(key)), ...kids);
  const box = h(
    'section.welcome',
    { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'purpose', tabindex: '-1' },
    h(
      'div.purpose',
      h('div.name', icon('driverless', 26), 'Handoff'),
      h('h2', { id: 'purpose' }, 'See how driverless trucks blend with your driver fleet'),
      h(
        'p',
        'Both will share your gate, your yard and your doors. Handoff plays a full day with the two together, shows how to manage them, and builds the business case for the benefits.',
      ),
      h(
        'div.row',
        button(seen ? 'Show me around again' : 'Show me how it works', () => end(around), {
          cls: seen ? '' : 'primary',
          ico: 'play',
        }),
        button(leave, () => end(), { cls: seen ? 'primary' : '' }),
      ),
      h('div.kinds', h('span.driver', 'With a driver'), h('span.av', 'Driverless')),
    ),
    h(
      'div.finds',
      h('h3', 'What do you want to find out?'),
      PARTS.map(({ name, lead, text, more }) =>
        h(
          'section',
          h('h4', name),
          go(lead, 'lead', h('small', text)),
          h(
            'div.pair',
            more.map(key => go(key, 'next')),
          ),
        ),
      ),
    ),
  );
  for (const el of behind) el.inert = true;
  document.body.classList.add('greeting');
  document.body.append(box);
  box.addEventListener('keydown', e => e.key === 'Escape' && end());
  box.focus({ preventScroll: true });
  return { end: () => end() };
}
