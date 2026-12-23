// Fleet Link: how a driverless truck proves to a dock who it is, and how the dock lets it in.
// Messages are standard JSON web tokens signed with ES256, so a fleet can use any JOSE library. See docs/fleet-link.md.
// Everything here runs on the Web Crypto API, the same in a browser and in Node.

const subtle = globalThis.crypto?.subtle,
  CURVE = { name: 'ECDSA', namedCurve: 'P-256' },
  SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const encode = new TextEncoder(),
  decode = new TextDecoder();
const toB64 = bytes => {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = text => JSON.parse(decode.decode(fromB64(text)));

export const LIMITS = { skew: 30, fresh: 60, pass: 600, offRoute: 500, atGate: 150 }; // seconds, seconds, seconds, metres, metres
export const available = !!subtle;
export const randomId = () => toB64(globalThis.crypto.getRandomValues(new Uint8Array(12)));

export async function newKey() {
  const pair = await subtle.generateKey(CURVE, true, ['sign', 'verify']),
    { kty, crv, x, y } = await subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { kty, crv, x, y } };
}

export async function sign(payload, privateKey, header = {}) {
  const head = toB64(encode.encode(JSON.stringify({ alg: 'ES256', ...header }))),
    body = toB64(encode.encode(JSON.stringify(payload)));
  return `${head}.${body}.${toB64(await subtle.sign(SIGN, privateKey, encode.encode(`${head}.${body}`)))}`;
}

export function read(token) {
  // what a token says, before anything is proven
  const [h, b, s, extra] = String(token).split('.');
  if (!h || !b || !s || extra != null) throw new Error('Not a signed token');
  return { header: json(h), payload: json(b), signed: `${h}.${b}`, signature: fromB64(s) };
}

export async function verify(token, jwk) {
  // the payload, or null when the signature does not fit the key
  try {
    const t = read(token);
    if (t.header.alg !== 'ES256') return null; // never trust another algorithm named by the sender
    const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, CURVE, false, [
      'verify',
    ]);
    return (await subtle.verify(SIGN, key, t.signature, encode.encode(t.signed))) ? t.payload : null;
  } catch {
    return null;
  }
}

/* ---------- the fleet's side ---------- */
// The fleet vouches for a truck's own key. The private key never leaves the truck.
export const issueCredential = (fleet, truck, jwk, now, days = 7) =>
  sign({ iss: fleet.id, sub: truck, cnf: { jwk }, iat: now, exp: now + days * 86400 }, fleet.key.privateKey, {
    typ: 'truck-credential+jwt',
  });
export const truckMessage = (truck, site, type, data, now) =>
  sign(
    { iss: truck.id, aud: site, typ: type, jti: randomId(), iat: now, credential: truck.credential, ...data },
    truck.key.privateKey,
    { typ: `${type}+jwt` },
  );

/* ---------- the dock's side ---------- */
export class Dock {
  // fleets: { fleet id: public key }. software: the driving software versions this site accepts.
  constructor({ site, key, fleets, software = [] }) {
    Object.assign(this, { site, key, fleets, software });
    this.bookings = new Map();
    this.revoked = new Set();
    this.seen = new Map();
    this.used = new Set();
  }

  // { load, truck, trailer, from, to } with times in seconds
  book(b) {
    this.bookings.set(b.load, b);
  }
  // Checks one arrival message in order. Every result is kept, so a person can see why a truck was stopped.
  // sensed: what the gate's own cameras see, { trailer }.
  async checkArrival(token, now, sensed = {}) {
    const checks = [],
      add = (key, ok, why) => {
        checks.push({ key, ok, why });
        return ok;
      };
    let m = null,
      cred = null;
    try {
      const claim = read(token).payload;
      cred = read(claim.credential).payload;
      const root = this.fleets[cred.iss];
      if (!root) add('identity', false, `The dock does not know the fleet "${cred.iss}"`);
      else if (!(await verify(claim.credential, root)))
        add('identity', false, 'The fleet did not sign this truck’s credential');
      else if (cred.exp < now) add('identity', false, 'The credential has expired');
      else if (this.revoked.has(cred.sub)) add('identity', false, 'The fleet has withdrawn this truck');
      else if (!(m = await verify(token, cred.cnf.jwk)) || m.iss !== cred.sub) {
        m = null;
        add('identity', false, 'The message was not signed with this truck’s key');
      } else add('identity', true, `Signed by ${cred.sub}, vouched for by ${cred.iss}`);
    } catch {
      add('identity', false, 'The message cannot be read');
    }
    if (!m) return { ok: false, checks, pass: null }; // nothing else in it can be trusted

    for (const [id, until] of this.seen) if (until < now) this.seen.delete(id);
    const age = now - m.iat,
      late = age > LIMITS.fresh || age < -LIMITS.skew;
    add(
      'fresh',
      !late && !this.seen.has(m.jti) && m.aud === this.site,
      m.aud !== this.site
        ? 'Meant for another site'
        : this.seen.has(m.jti)
          ? 'This exact message was used before'
          : late
            ? `Signed ${Math.round(Math.abs(age))} seconds ${age < 0 ? 'in the future' : 'ago'}`
            : 'New, and signed just now',
    );
    this.seen.set(m.jti, m.iat + LIMITS.fresh + LIMITS.skew);
    const b = this.bookings.get(m.load);
    add(
      'booking',
      !!b &&
        b.truck === m.iss &&
        b.trailer === m.trailer &&
        (sensed.trailer ?? m.trailer) === m.trailer &&
        now >= b.from &&
        now <= b.to,
      !b
        ? 'No booking for this load'
        : b.truck !== m.iss
          ? 'Booked for another truck'
          : b.trailer !== m.trailer
            ? 'Another trailer was booked'
            : (sensed.trailer ?? m.trailer) !== m.trailer
              ? `The camera reads trailer ${sensed.trailer}`
              : now < b.from || now > b.to
                ? 'Outside its time slot'
                : 'Load, trailer and slot match',
    );
    const r = m.route ?? {};
    add(
      'route',
      r.offRoute <= LIMITS.offRoute && r.toGate <= LIMITS.atGate,
      !(r.offRoute <= LIMITS.offRoute)
        ? `Went ${((r.offRoute ?? 0) / 1000).toFixed(1)} km off its planned route`
        : r.toGate <= LIMITS.atGate
          ? 'Kept to its route and is at the gate'
          : 'Not at the gate',
    );
    add(
      'seal',
      m.seal?.closed === true,
      m.seal?.closed ? `Seal ${m.seal.id} closed since loading` : `Seal ${m.seal?.id ?? ''} was opened`,
    );
    const known = this.software.includes(m.health?.software);
    add(
      'health',
      known && !m.health.faults.length,
      !known
        ? 'Driving software is not approved here'
        : m.health.faults.length
          ? `Open fault: ${m.health.faults.join(', ')}`
          : `Software ${m.health.software}, no faults`,
    );
    const ok = checks.every(c => c.ok);
    return { ok, checks, message: m, pass: ok ? await this.issuePass(m, now) : null };
  }

  // A pass opens the gate and one door, once, for ten minutes.
  issuePass(m, now, place = null) {
    return sign(
      { iss: this.site, sub: m.iss, load: m.load, place, jti: randomId(), nbf: now, exp: now + LIMITS.pass },
      this.key.privateKey,
      { typ: 'gate-pass+jwt' },
    );
  }

  async redeem(pass, truck, now) {
    const p = await verify(pass, this.key.jwk);
    if (!p) return { ok: false, why: 'The dock did not issue this pass' };
    if (p.sub !== truck) return { ok: false, why: 'The pass belongs to another truck' };
    if (now < p.nbf || now > p.exp) return { ok: false, why: 'The pass has expired' };
    if (this.used.has(p.jti)) return { ok: false, why: 'The pass was used before' };
    this.used.add(p.jti);
    return { ok: true, why: 'Valid' };
  }
}
