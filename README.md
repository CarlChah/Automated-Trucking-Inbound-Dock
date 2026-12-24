# Handoff

**[Try it](https://claude.ai/artifact/6C8qvSuCPYsnWWddurBeCa)** · or download this repository and open `index.html`

**Handoff tells a shipper, a carrier or a terminal operator how many driverless trucks their site can take, what to change first, and when it pays back, before they spend a dollar on gates, yards or robots.**

Driverless trucks are starting to run freight between cities. In the US they are [expected to cost the same per mile as trucks with a driver by 2028](https://www.freightwaves.com/news/kearney-mit-driverless-truck-cost-parity-2028). The site where the trip ends takes longer to get ready: [trials of self-driving yards run 12 to 18 months, and another 6 to 12 pass before one works](https://www.freightwaves.com/news/yard-automation-is-here-whats-blocking-adoption). So the decision about the site comes before the trucks do.

Handoff simulates that site. Trucks arrive day and night, prove who they are, drop a trailer and leave, and the freight is sorted and out on a van a few hours later. You choose the site or load your own receiving data, watch a full day in live 3D, and leave with a plan for five years that you can print.

![One load, from the highway through the gate and a door to its delivery van](docs/tour.webp)

## The answer for one site

A conventional site with 40 trucks a day, while driverless trucks go from 5% to 70% in five years:

| | Keep it as it is | **The plan** |
|---|---:|---:|
| Money to buy | $0 | **$3.3M** |
| To run it for five years | $14M | **$6.5M** |
| Trucks held past free time, year 5 | 43% | **7%** |
| Pays back in | | **2.6 years** |

![Make the case: five years next to doing nothing, with what to buy in each year](docs/case.jpg)

- **It starts with what is free.** Other booking times, and crews that start when the work is there, save $917,000 before anything is bought.
- **Most of it does not depend on driverless trucks.** Seven of the nine steps pay even if none ever come.
- **It says what waiting costs.** Start a year later, and $2.4M of the $4.3M gained in five years is gone.
- **It says what could go wrong,** how wrong each price can be, and when the answer is "Do not buy anything yet".
- **You can start on Monday,** with a list to walk your yard, a request for prices and terms for the trucking company.

[How the case is made, with all five options](docs/business-case.md)

## Three businesses to try it with

They are made up, and typical. You find them under **Start from**.

| | The problem | What Handoff finds |
|---|---|---|
| **A grocer** with 52 trucks a day, most of them cold | One truck in three is held past two hours, and the carriers send the bill | Another time for 10 trucks a day, one sorter less, and six crews early and four late in place of five all day take it to 8%, and save $970 a day. Nothing is bought |
| **A trucking company** with 26 of its own trucks a day on a 280-mile route | Drivers have to rest, and an hour at the site is an hour off the road | 15 driverless trucks do the work of 25, if the site lets them go quickly. Getting it ready takes $2.3M and pays back in 1.6 years |
| **A terminal operator** that handles 40 trucks a day for others | Driverless fleets ask for a price, and nobody knows what a truck costs | $235 a truck today. $134 pays for staff, fees and the whole plan |

## Which loads go first

It starts with a few routes, not with the whole site. A driver has to rest on a long one, a driverless truck does not. Handoff puts the routes in order, says how many your site can take, and writes the sheet that asks carriers for prices.

![Eight routes in order, each with the hours on the road with a driver and without, and the trucks it takes](docs/lanes.jpg)

## Your own trucks

Drop in the file your yard, dock or warehouse system exports. A plain gate log is enough, and it stays in your browser.

| | |
|---|---|
| ![The made-up month: when trucks wait, how many are on site, and one carrier that is held more often than others at the same hours](docs/today.jpg) | ![Every truck of one day as a block in the hour it is booked, before and after four calls](docs/day.jpg) |
| **Your trucks today:** what the file says before anything is simulated | **Plan one day:** four calls tonight take 16 trucks that stay too long down to 7 |

1. **Your trucks today.** When trucks wait, what that costs, which carriers are slower than their hours explain, and a list to check their bills for waiting. Nothing is simulated yet.
2. **The model learns your site.** It finds the crews and the gate time that give your times, and checks itself on days it has not seen.
3. **Every answer is about your site,** and with several sites in the file, about which one to get ready first.
4. **Plan tomorrow.** Which trucks will probably stay too long, who to call tonight, and a day sheet to print for the dock. One command does the same [every evening by itself](docs/your-data.md#every-evening-by-itself), and learns your site from last month's gate log.
5. **Did it work?** After a trial it says if the change helped, or if it was chance or just fewer trucks.

No file at hand? Try the [two made-up ones](examples). [What a file needs, and how each step works](docs/your-data.md)

## What you can do

- **Ask one of eight questions,** from "Can my site take driverless trucks?" to "What can I fix for free?". Each has a clear result and the changes to make in order.
- **Watch a day in live 3D.** Every truck drives a real route through the gate, across the yard and back into a door.
- **See what a truck sees** through its camera or laser scanner, with what it is doing, why, and what it is watching for.
- **Test it.** Break a door, start a snowstorm, cut the fleet link, or send a fake truck to the gate.
- **Compare two sites live,** on the same clock with the same trucks.
- **Take it to the meeting:** a business case that prints on four pages, a spreadsheet, a link, or a two-minute film.

| | |
|---|---|
| ![A robot arm on a self-driving yard tractor plugs the air and power lines into a trailer](docs/coupling.jpg) | ![Through the camera of a driverless truck that has stopped for a person in the yard](docs/truck-camera.jpg) |
| **Nobody in the cab**, so a robot arm connects the air and power lines | **What the truck sees**, with its reasons and the risks it watches |

New here? **Show me around** explains the page in nine stops. [Everything it does, with pictures](docs/guide.md)

## What it found

- **Driverless trucks make an unchanged site slower.** They wait at a door like any other truck, then need a 30-minute inspection before they can leave.
- **Dropping the trailer is what frees the truck.** Time on site falls by half, and arrivals can spread over the night.
- **Careful driving is not what slows a site down.** It adds about a minute to a 49-minute visit.
- **The best set-up is often smaller, not bigger.** For one site, the search met every target with 4 doors instead of 6.

[The numbers behind this, and where every default comes from](docs/numbers.md)

## Connecting trucks

A driverless truck has nobody to show papers at the gate. Handoff includes a small protocol for that, [Fleet Link](docs/fleet-link.md). A truck signs its messages with its own key, shares when it will arrive, and gets a slot. At the gate the site runs six checks: identity, fresh message, booking, route, seal and truck health. A truck that passes gets a pass that works once.

The cryptography is real and runs in your browser. **The fleet is simulated, and no real company is connected.** A [reference server](server/server.js) shows the site's side of a real connection:

```bash
npm ci
npm run demo   # one simulated truck books, shares its arrival time, arrives and enters
```

## How it works

The engine is a discrete-event simulation. It runs the day before, the day itself and the day after, so the site starts with trailers already in the yard, and only the middle day is scored. The 3D view reads the engine's state at any moment, so what you see is what is measured. On sites simple enough for queueing theory, its waiting times are [within 7% of the formula](docs/numbers.md#is-the-engine-right).

| File | Contents |
|---|---|
| [`src/sim.js`](src/sim.js) | The event queue: trucks, gate, yard tractors, doors, unloading, staging floor and results |
| [`src/lastmile.js`](src/lastmile.js) | Sorting, van bays, the van plan and the time from truck to van |
| [`src/path.js`](src/path.js), [`src/site.js`](src/site.js) | Site geometry and drivable routes: turning circles, reversing, braking, giving way |
| [`src/link/`](src/link) | Fleet Link: keys, signed messages, the six checks, gate passes and the simulated fleet |
| [`src/mind.js`](src/mind.js) | What a self-driving vehicle is doing at any moment, why, and what it watches for. It shows how such trucks work in general, not any maker's software |
| [`src/answers.js`](src/answers.js) | The questions and their answers |
| [`src/traffic.js`](src/traffic.js), [`src/fleet.js`](src/fleet.js) | The traffic map, and how many trucks a route needs |
| [`src/advisor.js`](src/advisor.js) | Finds what limits a site, the next best change, and the cheapest set-up that meets the targets |
| [`src/free.js`](src/free.js) | What a site can fix without buying anything: booking times, shifts and people |
| [`src/case.js`](src/case.js), [`src/figures.js`](src/figures.js) | The business case: five simulated years, what to buy in which one, payback, risks, and the prices with their sources |
| [`src/lanes.js`](src/lanes.js), [`src/dayplan.js`](src/dayplan.js) | Which routes go driverless first, and who to call the evening before a full day |
| [`src/business.js`](src/business.js) | The three made-up businesses |
| [`src/size.js`](src/size.js) | How many doors, stalls, people and machines a number of trucks needs |
| [`src/sites.js`](src/sites.js) | Several sites: a plan for each, and the best way to spend a limited amount of money |
| [`src/trial.js`](src/trial.js) | Did a change work? Days before and since, without what more or fewer trucks did, and how long a trial has to run |
| [`src/facts.js`](src/facts.js) | What a file says by itself: when trucks wait, how many are on site, and carriers next to others at the same hours |
| [`src/match.js`](src/match.js) | Finds the site behind the times in a file, and checks the model on days it has not used |
| [`src/data.js`](src/data.js), [`src/xlsx.js`](src/xlsx.js) | Reads Excel and CSV files, matches columns and checks rows |
| [`src/view/`](src/view) | The 3D site, drawn with [three.js](https://threejs.org). The laser scan is measured from the scene itself, not drawn by hand |
| [`src/ui/`](src/ui) | Set-up, dashboard, answers, the business case, the drafts to send, tours, charts and dialogs |
| [`cli.js`](cli.js) | Four of the answers without the page, for a scheduled job or another program |
| [`server/`](server) | Reference server for a fleet connection, without dependencies |
| `build.js` | Bundles everything into the single file `index.html` |

```bash
npm test        # hand-checked cases, queueing theory, the main numbers in this README, and hundreds of random sites checked for collisions, lost freight and deadlocks
npm run build   # writes index.html
npm run format  # keeps the code tidy
```

## Limits

- The sample trucks and the three businesses are made up. The check against real times has only been tried on made-up files, not on a real site's.
- The fleet is simulated, and no real company is connected.
- Prices are planning figures, not quotes. Each one shows its source or says that it is an assumption, and each one can be changed.
- How fast driverless trucks come is your choice, not a forecast.
- Use it to compare plans and to know which quotes to ask for, not as a budget. [All limits](docs/numbers.md#limits)
