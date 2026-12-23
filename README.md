# Automated Trucking Inbound Dock

**[Open the simulator](https://carlchah.github.io/Automated-Trucking-Inbound-Dock/)**

What has to change at a warehouse dock when some of the trucks arrive without a driver?

This browser tool simulates a day at an inbound dock that receives driverless and conventional trucks side by side. It follows each truck through the gate, yard, doors, unloading and launch inspection, and reports turn times, detention, labor and cost.

![The simulator mid-morning: driverless trailers dropped overnight are being unloaded while driver trucks use their own doors](docs/screenshot.png)

## What it shows

The same 40 trucks a day through four set-ups, averaged over 10 simulated days with the default inputs:

| | Today | Driverless trucks, same dock | Drop yard, automated gate | Robots on nights |
|---|---:|---:|---:|---:|
| Driverless share | 0% | 60% | 60% | 60% |
| Turn time, driverless trucks | – | 125 min | 40 min | 41 min |
| Trucks held past 2 h free time | 7% | 28% | 1% | 1% |
| Arrival to empty trailer | 91 min | 92 min | 161 min | 74 min |
| Dock labor hours a day | 80 | 92 | 60 | 44 |
| Dock cost a day | $3,090 | $4,015 | $3,105 | $3,095 |

- **Driverless trucks make an unchanged dock worse.** They back in and wait like any other truck, then need an inspection before they can leave.
- **Dropping the trailer is what frees the truck.** Turn time falls by two thirds, but trailers that arrive at night sit until a crew starts.
- **Robots on nights close that gap.** At these placeholder equipment prices the dock costs about the same as today; the gain is in time and labor hours, not in daily cost.

## What you can change

- **Trucks:** daily volume, driverless share, drop the trailer or wait at a door, daytime or 24-hour arrivals. You can also load your own truck list as CSV.
- **Site:** four door layouts, doors reserved for driverless trucks and yard moves, stalls, human or autonomous yard tractors, staffed or automated gate, launch pads.
- **Unloading:** crews, shift hours, robots and their rates.
- **Rules and assumptions:** arrival spread, remote help, inspection time, detention terms, wages and equipment costs.

The page plays the day live, draws a door timeline, compares the four set-ups with yours, and charts the effect of the driverless share from 0 to 100%.

## How it works

The engine in [`src/sim.js`](src/sim.js) is a discrete-event simulation. Each day is run between a copy of the day before and the day after, so it starts with trailers already in the yard. Only the middle day is scored.

| File | Contents |
|---|---|
| `src/sim.js` | The event queue, trucks, gate, yard tractors, doors, unloading and results |
| `src/site.js` | Site geometry, door layouts and routes on the ring road |
| `src/schedule.js` | The seeded sample day, driverless mix and arrival times |
| `src/score.js` | Targets, set-up comparison and driverless-share sweep |
| `src/config.js` | Every default, its range and the four set-ups |
| `src/csv.js`, `src/time.js` | Truck list files and clock times |
| `src/ui/` | The page: controls, site drawing, timeline and charts |
| `build.js` | Bundles `src/` into the single file `index.html` |

## Run it

Open `index.html` in a browser. There is nothing to install.

To change it, edit `src/` and rebuild with Node 20 or newer:

```bash
npm test        # hand-checked cases, plus 200 random docks checked for lost trucks, double bookings and deadlocks
npm run build   # writes index.html
```

## Where the defaults come from

| Input | Default | Basis |
|---|---|---|
| Staffed gate check-in | 5 min | [3 to 10 min per truck](https://www.supplychainbrain.com/technology/all-technology/blog/15882626/whats-actually-working-in-yard-automation-and-whats-just-hype), from a gate-automation vendor |
| Automated gate check-in | 0.5 min | [Under 20 s](https://www.supplychainbrain.com/technology/all-technology/blog/15882626/whats-actually-working-in-yard-automation-and-whats-just-hype) (vendor) and [about 3 s at a Loblaw site](https://www.freightwaves.com/news/a-look-at-how-loblaw-and-eaigle-are-bringing-automated-gates-to-a-national-distribution-network), rounded up |
| Launch inspection | 30 min | CVSA's [no-defect inspection before dispatch](https://cvsa.org/news/new-enhanced-cmv-inspection-program/); [30 to 40 min](https://smartloads.io/blog/who-loads-unloads-driverless-trucks) reported. Assumed here to apply to every departure |
| Free time | 2 h | The usual detention threshold. ATRI found drivers [detained at 39% of stops](https://truckingresearch.org/2024/09/new-research-documents-substantial-financial-and-safety-impacts-from-truck-driver-detention/) in 2023 |
| Warehouse wage | $26.02/h + 46% | [BLS warehousing wage](https://www.bls.gov/iag/tgs/iag493.htm) and [benefits](https://www.bls.gov/news.release/ecec.t02.htm) |
| Crew and robot rates, detention rate | 30 and 20 pallets/h, $75/h | Planning assumptions |
| Remote help, arrival spread, coupling times | 5% of moves, ± 10 to 20 min, 3 to 4 min | Planning assumptions |
| Robot, yard tractor and gate cost | $300, $350, $100 a day | Placeholders, not quotes |

## Limits

- The sample trucks are generated, not taken from a real site.
- Only the receiving dock is modelled. Outbound loads and linehaul savings from driverless trucks are left out.
- Detention is charged the same way for driverless trucks as for trucks with a driver.
- Trailers are palletized; floor-loaded freight would unload much more slowly.
- Results are for comparing set-ups, not for forecasting cost.

Adapted from Dock Control, the inbound and outbound dock simulator at [gehirn.cc/dock](https://gehirn.cc/dock).
