// One simulated truck goes through the whole protocol against a local server: book, share its arrival time, arrive, enter.
//   node server/demo.js
import { randomUUID } from 'node:crypto';
import { issueCredential, newKey, randomId, sign, truckMessage } from '../src/link/protocol.js';
import { createSite } from './server.js';

const SITE = 'site-01',
  gateKey = randomUUID(),
  now = () => Math.floor(Date.now() / 1000);
const fleet = { id: 'demo-fleet', key: await newKey() },
  key = await newKey(),
  truck = { id: 'TRK-0042', key, credential: await issueCredential(fleet, 'TRK-0042', key.jwk, now()) };
const { server } = await createSite({
  site: SITE,
  fleets: { [fleet.id]: fleet.key.jwk },
  software: ['drive-8.5'],
  gateKey,
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const post = async (path, body, headers) => {
  const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', body, headers }),
    answer = await r.json();
  console.log(`\nPOST ${path}  →  ${r.status}`);
  console.log(answer);
  return answer;
};

const load = { load: 'LD-204417', trailer: 'TL-58213' };
await post(
  '/v1/bookings',
  await sign(
    {
      iss: fleet.id,
      aud: SITE,
      typ: 'booking',
      jti: randomId(),
      iat: now(),
      truck: truck.id,
      slot: now() + 1800,
      ...load,
    },
    fleet.key.privateKey,
  ),
);
await post('/v1/eta', await truckMessage(truck, SITE, 'eta', { load: load.load, eta: now() + 2100 }, now()));
const { pass } = await post(
  '/v1/arrivals',
  await truckMessage(
    truck,
    SITE,
    'arrival',
    {
      ...load,
      route: { offRoute: 34, toGate: 24 },
      seal: { id: 'SL-771203', closed: true },
      health: { software: 'drive-8.5', faults: [] },
    },
    now(),
  ),
);
await post('/v1/passes/redeem', JSON.stringify({ pass, truck: truck.id }), { authorization: `Bearer ${gateKey}` });
server.close();
