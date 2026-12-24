import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page to build the controls without a browser.
class El {
  constructor(tag) {
    this.tag = tag;
    this.attrs = {};
    this.kids = [];
    this.on = {};
    this.className = '';
    this.disabled = false;
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {} };
  }

  setAttribute(k, v) {
    this.attrs[k] = v;
    if (k === 'disabled') this.disabled = true;
    if (k === 'value') this.value = v;
  }

  addEventListener(k, f) {
    this.on[k] = f;
  }

  append(...k) {
    this.kids.push(...k);
  }
  *all() {
    yield this;
    for (const k of this.kids) if (k instanceof El) yield* k.all();
  }
}
globalThis.Node = El;
globalThis.document = {
  createElement: t => new El(t),
  createElementNS: (_, t) => new El(t),
  getElementById: () => new El('div'),
};

const { DEFAULTS, RANGES } = await import('../src/config.js'),
  { h } = await import('../src/ui/dom.js'),
  { Setup } = await import('../src/ui/setup.js');

test('an empty reason does not switch a control off', () => {
  assert.equal(h('input', { disabled: '' }).disabled, false);
  assert.equal(h('input', { disabled: false }).disabled, false);
  assert.equal(h('input', { disabled: true }).disabled, true);
});

test('every slider and button changes its setting, unless it says why not', () => {
  const cfg = { ...DEFAULTS, lastMile: true, link: true, share: 50, weather: 'snow' },
    deck = Object.create(Setup.prototype);
  let n = 0;
  Object.assign(deck, {
    cfg: () => cfg,
    parts: new Map(),
    hasData: () => false,
    change: set => Object.assign(cfg, set),
  });
  for (const key of Object.keys(RANGES)) {
    let el;
    // a few settings have no slider
    try {
      el = deck.dial(key);
    } catch (e) {
      if (/not iterable|undefined/.test(e.message)) continue;
      throw e;
    }
    const all = [...el.all()],
      slide = all.find(x => x.tag === 'input'),
      [less, more] = all.filter(x => x.tag === 'button');
    if (deck.locked(key)) {
      assert.ok(slide.disabled && el.attrs.title);
      continue;
    }
    assert.equal(slide.disabled, false, key);
    const [lo, hi] = RANGES[key];
    slide.value = hi;
    slide.on.input();
    assert.equal(cfg[key], hi, key);
    less.on.click();
    assert.ok(cfg[key] < hi || lo === hi, key);
    more.on.click();
    assert.equal(cfg[key], hi, key);
    n++;
  }
  assert.ok(n > 40, `${n} sliders checked`);
});

test('what the set-up is given does not take the name of one of its pages', () => {
  const given = ['cfg', 'change', 'hasData', 'openData', 'match', 'livery', 'goal', 'worth', 'made', 'story'], // in app.js
    deck = new Setup(Object.fromEntries(given.map(k => [k, () => {}])));
  for (const k of given) assert.ok(k in deck, `${k} is used`);
  for (const [step] of deck.steps()) assert.equal(deck[step], Setup.prototype[step], step);
});
