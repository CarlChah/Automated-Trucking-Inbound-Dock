// A small reference server for Fleet Link: the site's end of the protocol in docs/fleet-link.md. No dependencies.
// It keeps everything in memory. Put it behind TLS, and replace the maps with your own storage, before real use.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { Dock, newKey, read, verify } from '../src/link/protocol.js';
import { Slots } from './slots.js';

const MAX_BODY = 16 * 1024,
  PER_MINUTE = 120; // bytes in a request; requests a minute from one address
const WINDOW = 3 * 3600; // s around its slot in which a booked truck may arrive
const now = () => Math.floor(Date.now() / 1000);
class Refused extends Error {
  constructor(status, message, more) {
    super(message);
    Object.assign(this, { status, more });
  }
}

export async function createSite({ site = 'site-01', fleets = {}, software = [], gateKey, slots = {} } = {}) {
  const key = await newKey(),
    dock = new Dock({ site, key, fleets, software }),
    plan = new Slots(slots),
    heard = new Map(),
    bySource = new Map();

  // A message from a fleet or a truck that is genuine, meant for this site, recent and new.
  async function genuine(token, type, publicKey) {
    const m = await verify(token, publicKey),
      t = now();
    if (!m) throw new Refused(401, 'The signature does not match');
    if (m.aud !== site || m.typ !== type) throw new Refused(400, `Not a "${type}" message for ${site}`);
    if (!(Math.abs(t - m.iat) <= 60)) throw new Refused(401, 'The message is too old, or the clock is wrong');
    for (const [id, until] of heard) if (until < t) heard.delete(id);
    if (!m.jti || heard.has(m.jti)) throw new Refused(409, 'This message was used before');
    heard.set(m.jti, m.iat + 120);
    return m;
  }

  const peek = token => {
    try {
      return read(token).payload;
    } catch {
      throw new Refused(400, 'Not a signed message');
    }
  };

  async function fromFleet(token, type) {
    const root = fleets[peek(token).iss];
    if (!root) throw new Refused(401, 'Unknown fleet');
    return genuine(token, type, root);
  }

  async function fromTruck(token, type) {
    const claim = peek(token),
      cred = peek(claim.credential),
      root = fleets[cred.iss],
      good = root && (await verify(claim.credential, root));
    if (!good || good.exp < now() || good.sub !== claim.iss || dock.revoked.has(good.sub))
      throw new Refused(401, 'The truck’s credential is not valid');
    return genuine(token, type, good.cnf.jwk);
  }

  const routes = {
    'GET /.well-known/jwks.json': async () => [200, { keys: [{ ...key.jwk, use: 'sig', alg: 'ES256', kid: site }] }],
    // The fleet books a load: { load, truck, trailer, slot }
    'POST /v1/bookings': async token => {
      const m = await fromFleet(token, 'booking');
      for (const f of ['load', 'truck', 'trailer'])
        if (typeof m[f] !== 'string' || !m[f] || m[f].length > 64) throw new Refused(422, `"${f}" is missing`);
      if (!(m.slot > now() - 3600)) throw new Refused(422, '"slot" has to be a time in the future, in seconds');
      const old = dock.bookings.get(m.load);
      if (old && old.fleet !== m.iss) throw new Refused(409, 'Another fleet booked this load');
      const p = plan.plan(m.load, m.slot);
      if (!p) throw new Refused(409, 'No door is free near that time');
      dock.book({
        load: m.load,
        truck: m.truck,
        trailer: m.trailer,
        fleet: m.iss,
        slot: p.at,
        door: p.door,
        from: p.at - WINDOW,
        to: p.at + WINDOW,
      });
      return [201, { load: m.load, door: p.door, slot: p.at }];
    },
    // The truck shares when it will arrive: { load, eta }
    'POST /v1/eta': async token => {
      const m = await fromTruck(token, 'eta'),
        b = dock.bookings.get(m.load);
      if (!b || b.truck !== m.iss) throw new Refused(404, 'No booking for this load and truck');
      if (!(m.eta > now() - 60)) throw new Refused(422, '"eta" has to be a time in the future, in seconds');
      const p = plan.plan(m.load, m.eta);
      if (!p) {
        plan.plan(m.load, b.slot);
        throw new Refused(409, 'No door is free near that time. The old slot stands.');
      }
      Object.assign(b, { slot: p.at, door: p.door, from: p.at - WINDOW, to: p.at + WINDOW });
      return [200, { load: m.load, decision: p.moved ? 'later' : 'confirmed', arriveAt: p.at, door: p.door }];
    },
    // The truck is at the gate. The answer lists every check, and holds a pass only when all of them succeed.
    'POST /v1/arrivals': async token => {
      const r = await dock.checkArrival(token, now()),
        door = r.ok ? dock.bookings.get(r.message.load).door : null;
      return [
        r.ok ? 200 : 403,
        {
          ok: r.ok,
          checks: r.checks,
          pass: r.ok ? await dock.issuePass(r.message, now(), door) : null,
          next: r.ok ? `Go to ${door}` : 'Go to the holding bay and wait for a person',
        },
      ];
    },
    // The gate itself asks whether it may open: { pass, truck }. Only the site's own equipment holds the gate key.
    'POST /v1/passes/redeem': async (body, headers) => {
      if (!gateKey || headers.authorization !== `Bearer ${gateKey}`)
        throw new Refused(401, 'Only the gate can use a pass');
      let b;
      try {
        b = JSON.parse(body);
      } catch {
        throw new Refused(400, 'Not JSON');
      }
      const r = await dock.redeem(String(b?.pass), b?.truck, now());
      return [r.ok ? 200 : 403, r];
    },
    // The fleet withdraws a truck at once, for example after a theft: { truck }
    'POST /v1/revocations': async token => {
      const m = await fromFleet(token, 'revocation');
      dock.revoked.add(m.truck);
      return [200, { truck: m.truck, revoked: true }];
    },
  };

  function busy(address) {
    const t = Date.now();
    if (bySource.size > 5000) bySource.clear();
    const s = bySource.get(address);
    if (!s || t - s.from > 60000) {
      bySource.set(address, { from: t, n: 1 });
      return false;
    }
    return ++s.n > PER_MINUTE;
  }

  async function body(req) {
    let size = 0;
    const parts = [];
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new Refused(413, 'The message is too long');
      parts.push(c);
    }
    return Buffer.concat(parts).toString('utf8').trim();
  }
  const server = createServer(async (req, res) => {
    let status = 500,
      answer = { error: 'Something went wrong' };
    try {
      if (busy(req.socket.remoteAddress)) throw new Refused(429, 'Too many requests');
      const path = req.url.split('?')[0],
        route = routes[`${req.method} ${path}`];
      if (!route)
        throw new Refused(Object.keys(routes).some(r => r.endsWith(` ${path}`)) ? 405 : 404, 'There is nothing here');
      [status, answer] = await route(await body(req), req.headers);
    } catch (e) {
      if (e instanceof Refused) {
        status = e.status;
        answer = { error: e.message };
      } else console.error(e);
    }
    res
      .writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...(status === 413 ? { connection: 'close' } : {}),
      })
      .end(JSON.stringify(answer));
  });
  server.requestTimeout = 10000;
  return { server, dock, plan };
}

// node server/server.js path/to/config.json   → { site, port, software, fleets: { "fleet-id": public JWK }, slots: { doors, minutes } }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readFile } = await import('node:fs/promises'),
    config = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : {},
    port = config.port ?? 8787;
  const { server } = await createSite({ ...config, gateKey: process.env.GATE_KEY });
  server.listen(port, '127.0.0.1', () =>
    console.log(`Fleet Link for ${config.site ?? 'site-01'} on http://127.0.0.1:${port}`),
  );
}
