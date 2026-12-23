import test from 'node:test';
import assert from 'node:assert/strict';
import { createSite } from '../server/server.js';
import { Slots } from '../server/slots.js';
import { issueCredential, newKey, randomId, sign, truckMessage } from '../src/link/protocol.js';

const SITE = 's1',
  now = () => Math.floor(Date.now() / 1000),
  good = {
    trailer: 'B1',
    route: { offRoute: 5, toGate: 9 },
    seal: { id: 'S', closed: true },
    health: { software: 'v1', faults: [] },
  };
async function world(t) {
  const fleet = { id: 'f1', key: await newKey() },
    key = await newKey(),
    truck = { id: 'T1', key, credential: await issueCredential(fleet, 'T1', key.jwk, now()) };
  const { server } = await createSite({
    site: SITE,
    fleets: { f1: fleet.key.jwk },
    software: ['v1'],
    gateKey: 'open-sesame',
    slots: { doors: 1, minutes: 60 },
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const post = async (path, body, headers) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', body, headers });
    return { status: r.status, ...(await r.json()) };
  };

  const fromFleet = (typ, data, by = fleet) =>
      sign({ iss: by.id, aud: SITE, typ, jti: randomId(), iat: now(), ...data }, by.key.privateKey),
    book = (over = {}) => fromFleet('booking', { load: 'L1', truck: 'T1', trailer: 'B1', slot: now() + 600, ...over });
  return {
    fleet,
    truck,
    server,
    post,
    fromFleet,
    book,
    say: (typ, data) => truckMessage(truck, SITE, typ, data, now()),
  };
}

test('book, share the arrival time, arrive and enter once', async t => {
  const w = await world(t),
    b = await w.post('/v1/bookings', await w.book());
  assert.equal(b.status, 201);
  assert.equal(b.door, 'D1');
  const e = await w.post('/v1/eta', await w.say('eta', { load: 'L1', eta: now() + 900 }));
  assert.equal(e.decision, 'confirmed');
  const a = await w.post('/v1/arrivals', await w.say('arrival', { load: 'L1', ...good }));
  assert.equal(a.status, 200);
  assert.equal(a.checks.length, 6);
  const enter = (headers, truck = 'T1') =>
      w.post('/v1/passes/redeem', JSON.stringify({ pass: a.pass, truck }), headers),
    gate = { authorization: 'Bearer open-sesame' };
  assert.equal((await enter({})).status, 401);
  assert.equal((await enter(gate, 'T2')).status, 403);
  assert.equal((await enter(gate)).status, 200);
  assert.equal((await enter(gate)).status, 403);
});

test('a truck that would have to wait is asked to come later', async t => {
  const w = await world(t),
    at = now() + 1200;
  await w.post('/v1/bookings', await w.book({ load: 'L0', truck: 'T0', slot: at }));
  await w.post('/v1/bookings', await w.book({ slot: at + 3600 }));
  const e = await w.post('/v1/eta', await w.say('eta', { load: 'L1', eta: at + 600 }));
  assert.equal(e.decision, 'later');
  assert.equal(e.arriveAt, at + 3600);
});

test('replays, forgeries, strangers and withdrawn trucks are refused', async t => {
  const w = await world(t),
    msg = await w.book();
  assert.equal((await w.post('/v1/bookings', msg)).status, 201);
  assert.equal((await w.post('/v1/bookings', msg)).status, 409);
  assert.equal(
    (
      await w.post(
        '/v1/bookings',
        await w.fromFleet(
          'booking',
          { load: 'L5', truck: 'T1', trailer: 'B1', slot: now() + 600 },
          { id: 'f1', key: await newKey() },
        ),
      )
    ).status,
    401,
  );
  assert.equal(
    (await w.post('/v1/bookings', await w.fromFleet('booking', {}, { id: 'f9', key: await newKey() }))).status,
    401,
  );
  assert.equal((await w.post('/v1/eta', await w.book({ load: 'L7' }))).status, 400);
  assert.equal(
    (await w.post('/v1/arrivals', await w.say('arrival', { load: 'L1', ...good, seal: { id: 'S', closed: false } })))
      .status,
    403,
  );
  assert.equal((await w.post('/v1/revocations', await w.fromFleet('revocation', { truck: 'T1' }))).status, 200);
  assert.equal((await w.post('/v1/eta', await w.say('eta', { load: 'L1', eta: now() + 900 }))).status, 401);
  assert.equal((await w.post('/v1/arrivals', await w.say('arrival', { load: 'L1', ...good }))).status, 403);
});

test('bad requests get a clear answer and never stop the server', async t => {
  const w = await world(t);
  for (const [path, body, status] of [
    ['/v1/bookings', 'hello', 400],
    ['/v1/bookings', '', 400],
    ['/v1/arrivals', '{}', 403],
    ['/v1/nowhere', '', 404],
    ['/.well-known/jwks.json', '', 405],
    ['/v1/arrivals', 'x'.repeat(20000), 413],
    ['/v1/bookings', await w.book({ load: 7 }), 422],
    ['/v1/bookings', await w.book({ slot: 5 }), 422],
  ])
    assert.equal((await w.post(path, body)).status, status, `${path} ${body.slice(0, 12)}`);
  assert.equal((await w.post('/v1/passes/redeem', 'x', { authorization: 'Bearer open-sesame' })).status, 400);
});

test('no door is ever booked twice', () => {
  const s = new Slots({ doors: 3, minutes: 45, stretch: 6000 });
  for (let i = 0; i < 300; i++) s.plan(`L${i % 80}`, 1000 + ((i * 7919) % 40000));
  for (const d of s.doors) {
    const b = [...d.busy].sort((x, y) => x.from - y.from);
    for (let i = 1; i < b.length; i++) assert.ok(b[i].from >= b[i - 1].to);
  }
  assert.equal(
    s.doors.reduce((n, d) => n + d.busy.length, 0),
    80,
  );
});
