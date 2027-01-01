// The opening screen: what Handoff is for, and the questions it answers, before anything else.
import { QUESTIONS } from '../answers.js';
import { button, h, icon } from './dom.js';

export const WORTH = { key: 'case', name: 'Is it worth the money?' };
// in the order somebody meets them: bring the trucks in, run the days, then pay for it
const COLUMNS = [
  ['Bring them in', 'driverless', ['ready', 'route', 'jam']],
  ['Manage both, every day', 'person', ['grow', 'bad', 'send']],
  ['Build the business case', 'target', [WORTH.key, 'free', 'best']],
];

// around: starts the walkthrough. ask: answers one of the questions. → { end }
export function welcome({ around, ask, done }) {
  const behind = [...document.body.children].filter(el => !el.inert); // out of reach for the keyboard until this closes
  const end = then => {
    for (const el of behind) el.inert = false;
    box.remove();
    done();
    then?.();
  };
  const box = h(
    'section.welcome',
    { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'What Handoff is for', tabindex: '-1' },
    h(
      'div.inside',
      h('h2', 'Run driverless trucks and your drivers together'),
      h(
        'p',
        'Driverless trucks will arrive next to trucks with a driver. Handoff plays a full day at one site with any mix of the two. See how they blend, how to manage them, and build the business case for the benefits.',
      ),
      h(
        'div.row',
        button('Show me how it works', () => end(around), { cls: 'primary', ico: 'play' }),
        button('Skip to the site', () => end()),
      ),
      h('h3', 'Or start with your question'),
      h(
        'div.columns',
        COLUMNS.map(([name, art, keys]) =>
          h(
            'section',
            h('h4', icon(art, 20), name),
            keys.map(k =>
              h(
                'button',
                { type: 'button', onclick: () => end(() => ask(k)) },
                k === WORTH.key ? WORTH.name : QUESTIONS[k].name,
              ),
            ),
          ),
        ),
      ),
    ),
  );
  for (const el of behind) el.inert = true;
  document.body.append(box);
  box.addEventListener('keydown', e => e.key === 'Escape' && end());
  box.focus({ preventScroll: true });
  return { end: () => end() };
}
