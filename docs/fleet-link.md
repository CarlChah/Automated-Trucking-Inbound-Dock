# Fleet Link

How a fleet of driverless trucks connects to a site: how a truck proves who it is, plans its arrival and gets through the gate with nobody in the cab or in a booth.

The simulator runs this protocol for real. Every driverless truck on screen signs its messages in your browser, and the site checks them. **The fleet itself is simulated. No real company, truck or site is connected.**

| Part | File |
|---|---|
| The protocol: keys, messages, the six checks, gate passes | [`src/link/protocol.js`](../src/link/protocol.js) |
| The simulated fleet, including fakes and faults | [`src/link/fleet.js`](../src/link/fleet.js) |
| A reference server for the site's side | [`server/server.js`](../server/server.js) |
| One truck going through every step | [`server/demo.js`](../server/demo.js) |

## Try it

```bash
npm run demo
```

This starts a server on your machine and sends one simulated truck through it: book, share an arrival time, arrive, enter.

## The four steps

1. **Trust.** The fleet gives the site its public key once, for example when the contract is signed. Each truck makes its own key pair, and the fleet signs a credential for it that lasts seven days. Private keys never leave the truck.
2. **Plan.** The fleet books a load. On the way the truck shares its arrival time. The site confirms the slot, or asks for a later one so the truck waits on the road and not in the yard.
3. **Arrive.** At the gate the truck sends one signed message. The site runs six checks on it.
4. **Enter.** If every check passes, the truck gets a pass for the gate and one door. The pass works once and expires in ten minutes. If any check fails there is no pass: the truck goes to a holding bay and a person decides.

## Messages

Every message is a [JSON web token](https://www.rfc-editor.org/rfc/rfc7519) signed with ES256 (ECDSA on P-256 with SHA-256), so a fleet can use any JOSE library. It is sent as the body of a `POST`. Times are seconds since 1970.

Every message carries:

| Field | Meaning |
|---|---|
| `iss` | Who signs: the truck, or the fleet |
| `aud` | The site it is meant for |
| `typ` | `booking`, `eta`, `arrival` or `revocation` |
| `iat` | When it was signed |
| `jti` | A random ID, never used twice |
| `credential` | On messages from a truck: the credential its fleet signed |

The credential is a token too. The fleet signs it. `sub` is the truck, `cnf.jwk` is the truck's public key ([RFC 7800](https://www.rfc-editor.org/rfc/rfc7800)) and `exp` is when it ends.

| Request | Signed by | Adds | Answer |
|---|---|---|---|
| `POST /v1/bookings` | Fleet | `load`, `truck`, `trailer`, `slot` | `201` with the door and the slot, or `409` if no door is free |
| `POST /v1/eta` | Truck | `load`, `eta` | `decision`: `confirmed` or `later`, with `arriveAt` and `door` |
| `POST /v1/arrivals` | Truck | `load`, `trailer`, `route`, `seal`, `health` | `200` with every check and a `pass`, or `403` with the checks that failed |
| `POST /v1/passes/redeem` | The site's gate, with its own key | `pass`, `truck` | Whether the gate may open. A pass works once |
| `POST /v1/revocations` | Fleet | `truck` | The truck is refused from then on |
| `GET /.well-known/jwks.json` | – | – | The site's public key, so a truck can check a pass |

An arrival message looks like this before it is signed:

```json
{
  "iss": "TRK-0042", "aud": "site-01", "typ": "arrival",
  "iat": 1798061464, "jti": "QEoi8giXDkiRcVP9",
  "load": "LD-204417", "trailer": "TL-58213",
  "route": { "offRoute": 34, "toGate": 24 },
  "seal": { "id": "SL-771203", "closed": true },
  "health": { "software": "drive-8.5", "faults": [] },
  "credential": "eyJhbGciOiJFUzI1NiIs…"
}
```

`route` is in metres: the furthest the truck was from its planned route, and how far it is from the gate now.

## The six checks

| Check | Passes when | Stops |
|---|---|---|
| Identity | A fleet the site trusts signed the credential, it has not expired or been withdrawn, and the truck's own key signed the message | A copied truck number or a forged message |
| Fresh | Signed within the last 60 seconds, for this site, and never seen before | A recording of an earlier message |
| Booking | Load, truck, trailer and time slot match a booking. The gate's camera can add the trailer number it reads | A real truck with the wrong trailer |
| Route | No more than 500 m off the planned route, and within 150 m of the gate | A trailer that was taken somewhere on the way |
| Seal | The electronic seal has been closed since loading | Freight that was opened |
| Health | Driving software the site accepts, and no open fault | A truck that should not drive among people |

If the identity check fails, nothing else in the message is trusted and the other checks do not run.

## What this does not cover

This is a working reference, not a certified product. Before real use:

- **TLS.** Put the server behind TLS 1.3. The signatures prove who sent a message, but they do not hide it.
- **Key storage.** Truck keys belong in a secure element in the truck, and the site's key in a hardware or cloud key store. The reference server makes a new key in memory each time it starts.
- **State.** Bookings, used passes and withdrawn trucks are kept in memory. They need a database that survives a restart.
- **Trust in what a truck reports.** Route, seal and health are the truck's own words. The signature proves the truck said it, not that it is true. The camera reading at the gate is the only outside check here.
- **A process around it.** Someone has to own key exchange, withdrawal and the holding bay, day and night.

Standards worth reading for a real connection: [IEEE 1609.2](https://iso-tc204.github.io/cybersecurity/security-standards) certificates for vehicle messages, ISO/SAE 21434 for vehicle cybersecurity engineering, UN R155 for cybersecurity management, and the [NMFTA appointment scheduling standard](https://dsdc.nmfta.org/apis/appointment-scheduling-api-standard) for booking.
