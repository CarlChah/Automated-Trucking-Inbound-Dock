import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, SECURITY, THREATS } from '../src/config.js';
import { DemoFleet } from '../src/link/fleet.js';
import { Dock, issueCredential, newKey, read, sign, truckMessage, verify } from '../src/link/protocol.js';

const NOW = 1_800_000_000,
  SITE = 'dock-a';
async function world() {
  const [fleetKey, dockKey, truckKey] = await Promise.all([newKey(), newKey(), newKey()]),
    fleet = { id: 'fleet-a', key: fleetKey };
  const truck = { id: 'T1', key: truckKey, credential: await issueCredential(fleet, 'T1', truckKey.jwk, NOW) },
    dock = new Dock({ site: SITE, key: dockKey, fleets: { 'fleet-a': fleetKey.jwk }, software: ['v1'] });
  dock.book({ load: 'L1', truck: 'T1', trailer: 'B1', from: NOW - 900, to: NOW + 900 });
  const data = {
    load: 'L1',
    trailer: 'B1',
    route: { offRoute: 10, toGate: 20 },
    seal: { id: 'S', closed: true },
    health: { software: 'v1', faults: [] },
  };
  return {
    fleet,
    truck,
    dock,
    data,
    send: (over = {}, at = NOW, site = SITE) => truckMessage(truck, site, 'arrival', { ...data, ...over }, at),
  };
}

const failed = r => r.checks.filter(c => !c.ok).map(c => c.key);

test('a good truck passes every check and gets a pass that works once', async () => {
  const w = await world(),
    r = await w.dock.checkArrival(await w.send(), NOW);
  assert.deepEqual(
    r.checks.map(c => c.key),
    Object.keys(CHECKS),
  );
  assert.ok(r.ok);
  assert.equal((await w.dock.redeem(r.pass, 'T2', NOW)).ok, false);
  assert.equal((await w.dock.redeem(r.pass, 'T1', NOW + 601)).ok, false);
  assert.equal((await w.dock.redeem(r.pass, 'T1', NOW + 5)).ok, true);
  assert.equal((await w.dock.redeem(r.pass, 'T1', NOW + 6)).ok, false);
});

test('a copied, old, future or misaddressed message is refused', async () => {
  const w = await world(),
    msg = await w.send();
  assert.ok((await w.dock.checkArrival(msg, NOW)).ok);
  assert.deepEqual(failed(await w.dock.checkArrival(msg, NOW + 1)), ['fresh']);
  assert.deepEqual(failed(await w.dock.checkArrival(await w.send({}, NOW - 120), NOW)), ['fresh']);
  assert.deepEqual(failed(await w.dock.checkArrival(await w.send({}, NOW + 120), NOW)), ['fresh']);
  assert.deepEqual(failed(await w.dock.checkArrival(await w.send({}, NOW, 'dock-b'), NOW)), ['fresh']);
});

test('forged identities are refused', async () => {
  const w = await world(),
    thief = await newKey(),
    stranger = { id: 'fleet-a', key: await newKey() },
    bad = async truck =>
      failed(await w.dock.checkArrival(await truckMessage(truck, SITE, 'arrival', w.data, NOW), NOW));
  assert.deepEqual(await bad({ ...w.truck, key: thief }), ['identity']); // a stolen credential without the truck's key
  // a fleet that only uses a trusted name
  assert.deepEqual(
    await bad({ id: 'T1', key: thief, credential: await issueCredential(stranger, 'T1', thief.jwk, NOW) }),
    ['identity'],
  );
  assert.deepEqual(
    await bad({
      id: 'T1',
      key: thief,
      credential: await issueCredential({ ...stranger, id: 'fleet-x' }, 'T1', thief.jwk, NOW),
    }),
    ['identity'],
  );
  // expired
  assert.deepEqual(
    await bad({ ...w.truck, credential: await issueCredential(w.fleet, 'T1', w.truck.key.jwk, NOW - 30 * 86400) }),
    ['identity'],
  );
  assert.deepEqual(await bad({ ...w.truck, id: 'T9' }), ['identity']); // a real truck using another truck's name
  w.dock.revoked.add('T1');
  assert.deepEqual(await bad(w.truck), ['identity']);
  assert.deepEqual(failed(await w.dock.checkArrival('garbage', NOW)), ['identity']);
});

test('changing a signed message breaks it, and unsigned tokens are never accepted', async () => {
  const w = await world(),
    msg = await w.send(),
    [h, b, s] = msg.split('.'),
    enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  assert.deepEqual(failed(await w.dock.checkArrival(`${h}.${enc({ ...read(msg).payload, load: 'L2' })}.${s}`, NOW)), [
    'identity',
  ]);
  assert.deepEqual(failed(await w.dock.checkArrival(`${enc({ alg: 'none' })}.${b}.${s}`, NOW)), ['identity']);
  assert.equal(await verify(await sign({ a: 1 }, w.truck.key.privateKey, { alg: 'HS256' }), w.truck.key.jwk), null);
});

test('wrong load, trailer, slot, route, seal and software are each named', async () => {
  const w = await world(),
    one = async (over, sensed) => failed(await w.dock.checkArrival(await w.send(over), NOW, sensed));
  assert.deepEqual(await one({ load: 'L9' }), ['booking']);
  assert.deepEqual(await one({ trailer: 'B2' }), ['booking']);
  assert.deepEqual(await one({}, { trailer: 'B7' }), ['booking']);
  assert.deepEqual(await one({ route: { offRoute: 4000, toGate: 20 } }), ['route']);
  assert.deepEqual(await one({ route: undefined }), ['route']);
  assert.deepEqual(await one({ seal: { id: 'S', closed: false } }), ['seal']);
  assert.deepEqual(await one({ health: { software: 'v0', faults: [] } }), ['health']);
  assert.deepEqual(await one({ health: { software: 'v1', faults: ['brakes'] } }), ['health']);
});

test('the demo fleet fails exactly the check each threat is about', async () => {
  const f = await DemoFleet.create(),
    u = threat => ({ key: `0|IN-01${threat}`, id: 'IN-01', arrive: 600, tl: {}, threat });
  assert.ok((await f.check(u(null))).ok);
  for (const [threat, t] of Object.entries(THREATS))
    assert.deepEqual(failed(await f.check(u(threat))), [t.check], threat);
  for (const s of Object.values(SECURITY)) for (const c of s.checks) assert.ok(CHECKS[c]);
});
