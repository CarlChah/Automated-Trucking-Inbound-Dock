# Handoff

**[Try it](https://claude.ai/artifact/6C8qvSuCPYsnWWddurBeCa)** · or download this repository and open `index.html`

**Handoff tells a shipper, a carrier or a terminal operator how many driverless trucks their site can take, what to change first, and when it pays back, before they spend a dollar on gates, yards or robots.**

Driverless trucks are starting to run freight between cities. In the US they are [expected to cost the same per mile as trucks with a driver by 2028](https://www.freightwaves.com/news/kearney-mit-driverless-truck-cost-parity-2028). The site where the trip ends takes longer to get ready: [trials of self-driving yards run 12 to 18 months, and another 6 to 12 pass before one works](https://www.freightwaves.com/news/yard-automation-is-here-whats-blocking-adoption). So the decision about the site comes before the trucks do.

Handoff simulates that site. Trucks arrive day and night, prove who they are, drop a trailer and leave, and the freight is sorted and out on a van a few hours later. You choose the site or load your own receiving data, watch a full day in live 3D, and leave with a plan for five years that you can print.

![One load, from the highway through the gate and a door to its delivery van](docs/tour.webp)

## From a problem to a decision

![Make the case: five years next to doing nothing, with what to buy in each year](docs/case.jpg)

The last step is called **Make the case**. You say who you are and how fast driverless trucks will come. Handoff then simulates the next five years, tries every purchase in every year, and keeps those that earn back their price.

With the default inputs, for a conventional site with 40 trucks a day that goes from 5% to 70% driverless:

| | Keep it as it is | What is free | People and doors | **Step by step** | All at once |
|---|---:|---:|---:|---:|---:|
| Money to buy | $0 | $0 | $322k | **$3.3M** | $3.3M |
| To run it for five years | $14M | $14M | $16M | **$7.0M** | $5.1M |
| Cost of each truck it handles | $214 | $210 | $246 | **$157** | $128 |
| Better off after five years | | $274k | -$2.1M | **$3.8M** | $5.7M |
| Pays back in | | | Not in five years | **3.0 years** | 2.0 years |
| Most money out at once | $0 | $0 | $2.1M | **$1.9M** | $3.3M |
| Trucks held past free time, year 5 | 43% | 23% | 9% | **7%** | 7% |

- **Doing nothing has a price.** Running costs rise from $2.7M to $3.0M a year, and by year 5 almost half of the trucks wait past their free time.
- **It starts with what is free.** Fewer trucks in the busy hours, and the number of people that suits that, save $274,000 before anything is bought. The plan is still worth $3.5M more than a site that has done this. [More below](#what-can-you-fix-for-free).
- **Most of the plan does not depend on driverless trucks.** Seven of nine steps are worth it even if none ever come. The other two are marked, with the share of driverless trucks from which they pay.
- **It says what could go wrong.** Trucks come two years late, everything costs half more, robots work a quarter slower: the plan still pays. If only half of the staff saving comes true, it ends $51,000 short.
- **It says how wrong it can be.** For each machine it shows the slowest it may work and the most it may cost before the plan is better off without it. That is the number to get into a contract.
- **It also says no.** When nothing earns back its price, the answer is "Do not buy anything yet", with the purchase that comes closest and the price at which it would be worth it.
- **Your own file comes first.** Load a gate log and see when trucks wait, what that costs, and which carriers are held more often than others at the same hours. Nothing is simulated for that. [More below](#your-trucks-today).
- **You can check it before you believe it.** Upload when your trucks came and left, and Handoff shows whether its trucks take as long as yours did. [More below](#does-the-model-behave-like-your-site).
- **It says which site goes first.** With the trucks of several sites in one file, it makes a plan for each and shows where a limited amount of money does the most. [More below](#which-site-first).
- **It checks if the trial worked.** After the first purchase, load the days before and since. Handoff says if it helped, or if it was chance or just fewer trucks. [More below](#did-it-work).
- **You take it to the meeting.** One click makes a business case that prints on three pages: the answer, the options, the risks, the next steps and where every figure is from. A spreadsheet has every option and year, and a link opens the same case with the same prices on somebody else's computer.
- **You can start on Monday.** The next steps come with three papers, filled in from the plan. A list to walk your yard with, for what no simulation can see. A request for a price for suppliers, which leaves out what you would pay at most. And terms for the handoff with the trucking company.

### Three businesses to try it with

They are made up, and typical. Each one has a problem, a site and a question. You find them under **Start from**.

![The step "Start from": a grocer, a trucking company and a terminal operator, each with a problem](docs/businesses.jpg)

| | The problem | The first answer | If nothing changes | The five-year case |
|---|---|---|---|---|
| **A grocer** with 52 trucks a day, most of them cold | One truck in three is held past two hours, and the carriers send the bill | Another time for 10 trucks a day, one crew more and one sorter less take it from 33% to 7%, and save $460 a day. Nothing is bought | 58% of trucks held by year 5 | $3.4M in, back in 2.7 years |
| **A trucking company** with 26 of its own trucks a day on a 280-mile route | Drivers have to rest, and an hour at the site is an hour off the road | 15 driverless trucks do the work of 25 | 41% of trucks held by year 5 | $2.3M in, back in 1.7 years |
| **A terminal operator** that handles 40 trucks a day for others | Driverless fleets ask for a price, and nobody knows what a truck costs | $235 a truck as the site runs today | 72% of trucks held by year 5 | $141 a truck pays for staff, fees and the whole plan in five years. Rent and profit come on top |

Doing nothing gets worse every year in all three. Careful trucks without a driver wait at a door like any other truck, and need an inspection before they leave.

The costs follow from who you are. A shipper pays the fee when a truck is held too long. A carrier pays for every hour its trucks spend on site. A terminal operator also gets the least it should charge.

![The case of the terminal operator: what a truck costs today, and what to charge at least](docs/terminal.jpg)

Prices are planning figures, not quotes. Each one shows its source or says that it is an assumption, and each one can be changed.

| | |
|---|---|
| ![The first page of a printed business case](docs/business-case.jpg) | ![A list to walk the yard with, a request for a price and the terms for the handoff](docs/papers.jpg) |
| **The business case** for your boss | **Three papers** to start with: a list for the yard, and drafts for suppliers and for the trucking company |

## What it answers

The same 40 trucks a day through four sites, averaged over ten simulated days with the default inputs:

| | Conventional site | First driverless lane | Driverless hub | Lights-out hub |
|---|---:|---:|---:|---:|
| Driverless trucks | 0% | 40% | 80% | 100% |
| Truck time on site | 96 min | 1 h 48 | 49 min | 44 min |
| Trucks held past 2 h free time | 30% | 36% | 1% | 0% |
| From truck gate to a leaving van | 2 h 51 | 2 h 35 | 2 h 51 | 3 h 05 |
| Vans leaving on time | 89% | 88% | 95% | 93% |
| Staff hours a day | 208 | 200 | 96 | 20 |
| Cost a day | $9,190 | $9,250 | $6,800 | $4,620 |

- **Driverless trucks make an unchanged site slower.** They wait at a door like any other truck, then need an inspection before they can leave.
- **Dropping the trailer is what frees the truck.** Time on site falls by half, and arrivals can spread over the night.
- **Somebody or something has to connect the trailer.** With nobody in the cab, the air and power lines need a robot arm or a person. If the driverless hub sends that person home at night, trucks wait up to 8 hours and the average visit grows from 49 minutes to over 4 hours. A person day and night fixes it for about $800 a day more than robot arms.
- **Careful driving is not what slows a site down.** Self-driving trucks that move slower, keep more room and stop for people add about a minute to a 49-minute visit. The inspection before they leave takes 30.
- **Loads going out need dropped trailers.** Loading 40% of the emptied trailers again adds an hour to every visit at the conventional site. At the lights-out hub it adds nothing, because a truck leaves with a trailer that was loaded before it came.
- **A quick site means fewer trucks.** On a 240-mile route, 19 driverless trucks do the work of 34 with one driver each. They can run around the clock, and an extra hour at each end costs almost four more trucks.
- **The best set-up is often smaller, not bigger.** For the driverless hub, the built-in search meets every target with 4 doors instead of 6 and cuts the daily cost by about half.

## What you can do

- **Start with a question.** Can my site take driverless trucks? What can I fix for free? Do careful trucks cause a jam? How many trucks a day can it take? Can it send loads out too? How many trucks does the route need? Does it survive a bad day? What is the cheapest way to run it?
- **Set up the site** in short steps: trucks, how carefully they drive, security, doors and yard, last mile, robots and people, bad days, speeds and costs. Three made-up businesses and four ready-made sites get you started.
- **Watch it run.** Every truck drives a real route: through the gate, across the yard, backing into a door. Vans load and leave on the other side of the building. Go to any minute of the day.
- **See what a truck sees.** Click any vehicle and open its camera or its laser scanner. A panel says what it is doing, why, and which risks it is watching: people on foot, vehicles close by, the weather, the fleet link.
- **See the traffic.** Colour on the ground shows where vehicles drove, where they stopped for people and where they waited for a clear path.
- **Compare two sites live.** Drag a line across the picture to see your site and another one side by side, with the same trucks on the same clock.
- **Watch the film.** Two minutes, full screen, and it runs by itself: one load from the highway to its van, the rest of the day in 20 seconds, and the day's numbers.
- **Follow one load.** A short tour plays one truck's day in about ten steps, from the highway to the van that delivers its parcels.
- **Decide who connects trailers** when a truck comes without a driver: its own robot arm, a person on shift, or a person day and night.
- **Test it.** Break a door, stop a robot, start a snowstorm, cut the fleet link, or send a fake truck to the gate. Snow settles while the storm lasts, and driverless trucks wait it out.
- **Make the case.** Five years of buying step by step, next to doing nothing, with payback, risks and next steps. Watch any year of the plan in 3D.
- **Get the answer.** One page answers all eight questions for your site. Each has a clear result, the numbers behind it, and the changes to make in order. One click puts them on your site.
- **Share a report.** One file with a picture of your site, the answers and the numbers. It opens in any browser and prints on three pages.
- **Pick your numbers.** The dashboard shows six at a time, with ready-made sets for the whole site, doors, last mile, yard and money.

New here? **Show me around** explains the page in nine stops. The 3D view shows full detail wherever the computer keeps up. Where it cannot, it times one picture, gives up just enough detail to run smoothly, and brings it back when there is room. The gem button above the view fixes the detail at full or light.

**The same trucks at the same minute: a conventional site on the left, a lights-out hub on the right**

![Dragging a line between two sites that run on the same clock](docs/compare.webp)

| | |
|---|---|
| ![A driverless truck on the highway, the first shot of the film](docs/film.jpg) | ![A robot arm on a self-driving yard tractor plugs the air and power lines into a trailer](docs/coupling.jpg) |
| **The film** starts on the highway and follows one load | **Nobody in the cab**, so a robot arm connects the air and power lines |
| ![Through the camera of a driverless truck that has stopped for a person in the yard](docs/truck-camera.jpg) | ![Colour on the ground shows where trucks drove, stopped and waited](docs/traffic.jpg) |
| **What the truck sees**, with its reasons and the risks it watches | **Traffic so far today**, with a post wherever a truck stopped or waited |
| ![The answer to "Can my site take driverless trucks?"](docs/answer.jpg) | ![The site at dusk, with the numbers that matter below it](docs/screenshot.jpg) |
| **An answer**, with what to change first | **The dashboard**, six numbers you choose |
| ![Eight questions about one site, each with its answer](docs/all-answers.jpg) | ![The first page of a report, with a picture of the site](docs/report.jpg) |
| **All answers** for your site on one page | **A report** you can send to others |
| ![Driverless trucks lined up in a snowy yard at night, after waiting out a storm](docs/snow.jpg) | ![Two trailers at the doors, one with a robot unloading it, above a chart of every door](docs/doors.jpg) |
| **After a snowstorm**, when all the trucks that waited arrive at once | **The doors**, and when each one was in use |

## What can you fix for free?

Before anybody buys a robot, somebody should ask what other booking times and shifts would do. Handoff tries limits on how many trucks are booked in an hour, when the shift starts, and how many people work. Nothing is bought.

![Six of 40 trucks get another time, which cuts the trucks held past free time from 29% to 11%](docs/free.jpg)

At the conventional site, moving 6 of 40 trucks out of the morning cuts the share of trucks held past free time by half, with the same people. One crew more and one sorter less take it to 11%, and the day costs $350 less. One click saves the list of trucks to call, with the old and the new time of each. It works the same with your own file.

## Connecting trucks

A driverless truck has nobody to show papers at the gate. Handoff includes a small protocol for that, [Fleet Link](docs/fleet-link.md). A truck signs its messages with its own key, shares when it will arrive, and gets a slot. At the gate the site runs six checks: identity, fresh message, booking, route, seal and truck health. A truck that passes gets a pass that works once.

The cryptography is real and runs in your browser. **The fleet is simulated, and no real company is connected.** A [reference server](server/server.js) shows the site's side of a real connection:

```bash
npm ci
npm run demo   # one simulated truck books, shares its arrival time, arrives and enters
```

## Use your own data

Click **Your data** and drop in an Excel or CSV file with one row per truck. The file your yard, dock or warehouse system exports should load as it is: the usual column names are known in English, French and Spanish, times can be `7:30 AM`, `07:30`, `0730` or `7h30`, and a plain gate log works too. You see which column was taken for what, every row is checked, and what had to be assumed is said. The file stays in your browser.

| Column | Needed | What it is |
|---|---|---|
| Appointment | Yes | Booked arrival time, such as `07:30` or `2026-11-16 07:30`. Without it, the actual arrival counts as booked |
| Pallets | Useful | Pallets on the trailer, 1 to 30. Without it, every truck counts with 22 |
| Date | | Day of the appointment. With several days you can watch a typical day or the busiest one |
| Actual arrival | Useful | When the truck really checked in. It replaces the random early and late arrivals |
| Departure | Useful | When the truck left the site. With the actual arrival it lets Handoff check its model against your site |
| Truck or load ID | | Rows with the same ID on the same day are added up as one truck |
| Carrier | | Trucking company |
| Trailer type | | `dry`, `refrigerated` or `floor-loaded` |
| Live or drop | | `live` if the driver waits, `drop` if the trailer is left |
| Driverless | | `yes` or `no` |
| Status | | Bookings that were cancelled or missed are left out |
| Site | | Which of your sites the truck came to, if there are several |

A file can cover up to a year. Days with less than half of the usual trucks, such as weekends, are left out when Handoff plans, and the days it simulates come from the whole file. A template with these columns is in the tool.

### Your trucks today

A file with real arrivals and departures has answers in it before anything is simulated. The first page after the upload shows how many trucks stay past free time and what that costs, at which hours of which days, how many trucks are on site at once, and what to do with it.

![The made-up month: a map of the week with the hours when trucks wait, the trucks on site through the day, and one carrier that is held more often than others at the same hours](docs/today.jpg)

A carrier that always comes at ten waits longer because of ten o'clock. So each carrier is put next to the other trucks that came at the same hours, and only a difference that is almost certainly not chance is named. The page prints on one sheet, and the carriers go to a spreadsheet. **Get answers**, then **Your trucks today** has a made-up month to try it with.

### Does the model behave like your site?

A plan is only as good as the model behind it. When the file says when each truck really came and left, Handoff looks for the crews, their speed and the time at the gate that give the same times on site. It uses every other day for that, and then compares itself with your trucks on days it has not used.

![The check with the made-up week: time on site in the file next to time on site in the model, and the site it found](docs/match.jpg)

It says so when the model does not fit, or when it is right on average but does not know which trucks take long. The site it found can be used as today's site in the business case.

No file at hand? **Your data** has a made-up week at a busy site to try it with.

### Which site first?

Nobody can get every site ready at once. With a **Site** column in the file, Handoff finds what each site is like today, makes a five-year plan for each one, and puts them in the order in which a dollar brings back the most. Then you say how much money there is, and it picks the sites that make the best use of it.

![Five made-up sites in order, with a line that shows what each amount of money brings](docs/sites.jpg)

Any site opens as its own business case with one click. The ranking prints on one page. **Your data** has a made-up company with five sites to try it with. In that company the second-smallest site comes before a bigger one, and the smallest should not buy anything yet.

### Did it work?

After a trial everybody has an opinion. Load a file with the days before and since the change, say which day it started, and Handoff compares them.

![The made-up trial: trucks held on each day before and since the change, with a dashed line for what would have happened without it](docs/trial.jpg)

In the made-up trial above, trucks held fell from 41% to 19%. That looks like 22 points, but there were also fewer trucks. Only 11 points come from the change, and with 95% certainty it is between 2 and 20.

- **It tells success from chance.** Each day is one measurement. When the answer could still be chance it says "Too early to say", and about how many more days would tell.
- **It puts a value on it.** With the price and the staff hours before and since, it shows what the change is worth in a year and when it pays for itself. Truck time counts only once it is more than chance.
- **It plans the trial, too.** Before there is a file, it shows what the first purchases of your plan should change, and how many weeks it takes to see it. Some save people and leave truck times as they are, so waiting for shorter truck times would tell you nothing.

The result prints on one page.

## How it works

The engine is a discrete-event simulation. It runs the day before, the day itself and the day after, so the site starts with trailers already in the yard, and only the middle day is scored. The 3D view reads the engine's state at any moment, so what you see is what is measured.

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
| [`src/business.js`](src/business.js) | The three made-up businesses |
| [`src/sites.js`](src/sites.js) | Several sites: a plan for each, and the best way to spend a limited amount of money |
| [`src/trial.js`](src/trial.js) | Did a change work? Days before and since, without what more or fewer trucks did, and how long a trial has to run |
| [`src/facts.js`](src/facts.js) | What a file says by itself: when trucks wait, how many are on site, and carriers next to others at the same hours |
| [`src/match.js`](src/match.js) | Finds the site behind the times in a file, and checks the model on days it has not used |
| [`src/data.js`](src/data.js), [`src/xlsx.js`](src/xlsx.js) | Reads Excel and CSV files, matches columns and checks rows |
| [`src/view/`](src/view) | The 3D site, drawn with [three.js](https://threejs.org). The laser scan is measured from the scene itself, not drawn by hand |
| [`src/ui/`](src/ui) | Set-up, dashboard, answers, the business case, the drafts to send, tours, charts and dialogs |
| [`server/`](server) | Reference server for a fleet connection, without dependencies |
| `build.js` | Bundles everything into the single file `index.html` |

```bash
npm test        # hand-checked cases, plus hundreds of random sites checked for collisions, lost freight, double bookings and deadlocks
npm run build   # writes index.html
npm run format  # keeps the code tidy
```

## Where the defaults come from

| Input | Default | Basis |
|---|---|---|
| Staffed gate check-in | 5 min | [3 to 10 min per truck](https://www.supplychainbrain.com/technology/all-technology/blog/15882626/whats-actually-working-in-yard-automation-and-whats-just-hype), from a gate-automation vendor |
| Automated gate check-in | 0.5 min | [Under 20 s](https://www.supplychainbrain.com/technology/all-technology/blog/15882626/whats-actually-working-in-yard-automation-and-whats-just-hype) (vendor) and [about 3 s at a Loblaw site](https://www.freightwaves.com/news/a-look-at-how-loblaw-and-eaigle-are-bringing-automated-gates-to-a-national-distribution-network), rounded up |
| Connecting or disconnecting a trailer | 4 or 3 min | Planning assumption for the whole step: legs, lines and a test. Robot arms that connect the air lines [have been shown on autonomous yard trucks](https://www.truckinginfo.com/10215315/isee-unveils-auto-coupling-system-for-autonomous-yard-trucks). No published time for them was found |
| Launch inspection | 30 min | CVSA's [no-defect inspection before dispatch](https://cvsa.org/news/new-enhanced-cmv-inspection-program/); [30 to 40 min](https://smartloads.io/blog/who-loads-unloads-driverless-trucks) reported. Assumed here to apply to every departure |
| Free time | 2 h | The usual detention threshold. Drivers were [detained at 39% of stops](https://ttnews.com/articles/atri-driver-detention-2023) in 2023, and at 56% with a refrigerated trailer |
| Case robot, loose cases | 600/h | [600 to 800 an hour](https://www.automate.org/motion-control/industry-insights/boston-dynamics-stretch-scales-in-autonomous-truck-unloading), from a robot maker |
| Warehouse wage | $26.02/h + 46% | [BLS warehousing wage](https://www.bls.gov/iag/tgs/iag493.htm) and [benefits](https://www.bls.gov/news.release/ecec.t02.htm) |
| Crew, forklift, cart and sorting rates, van size and loading time, detention rate | See the tool | Planning assumptions |
| Yard speed of self-driving trucks, extra room, stops for people, people crossing | 75% of a driver, 10 ft, 25 s, 2 to 16 an hour | Planning assumptions. No published figures were found |
| Hours for a driver | 11 h driving within 14 h | [US hours-of-service rules](https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations). The weekly limit is left out |
| Route length, average speed, part of the day a truck can work | 240 miles, 55 mph, 90% | Planning assumptions |
| Remote help, arrival spread, faults, no-shows, share of trucks with a problem at the gate | See the tool | Planning assumptions |
| Robots, carts, tractors, gate, doors, stalls and van bays, cost a day | See the tool | The prices below, spread over 8 years for equipment and 20 for buildings, with 8% interest, 12% service a year and 300 working days |
| Pallet robot, put-away cart | $200,000, $85,000 | The top of the [ranges for automated forklifts and tow vehicles](https://qviro.com/blog/agv-robot-price/) |
| Case robot | $300,000 | [A reported order](https://www.kronarobot.com/insights/container-unloading-robots-comparison/) of about 400 for $120 million, not confirmed by either company |
| Dock door | $115,000 | [$80,000 to $150,000](https://terrapincg.com/news/loading-dock-equipment-cost-per-door-2026) in a finished building |
| Self-driving yard tractor | $400,000 | Assumption, on top of [$300,000 to $350,000 for an electric one](https://www.ttnews.com/articles/electric-yard-tractors-cost) with a driver |
| An hour of a truck, for your own fleet | $106.69, of which 44% the driver | [ATRI, for 2025](https://www.trucknews.com/transportation/cost-to-operate-a-truck-hit-record-2-34-per-mile-in-2025-atri-says/1003218450/) |
| Automated gate, sorting robot, robot arm, stall, van bay, service, training, cost of money | Under "Every figure" | Planning assumptions |

Every one of them can be changed in the tool.

## Limits

- The sample trucks are generated, not taken from a real site. The three businesses are made up too.
- The simulation stops at the van's exit. Delivery routes are not planned. The highway only counts in the question about fleet size, and its fuel and driver costs are left out. So is what a smaller fleet saves.
- A robot arm or a person connects every trailer at the first try, in 3 to 4 minutes. A person also needs 2 minutes to walk there.
- Freight going out stands ready behind the doors. Bringing it there from storage is not simulated.
- Detention is charged the same way for driverless trucks as for trucks with a driver.
- Sorting is modelled as a flow of pallets, not parcel by parcel.
- A carrier may not agree to another booking time, and a store may need its freight in the morning. Handoff does not know either.
- "Your trucks today" shows what happened, not why. A carrier that is held longer may have harder loads.
- The check against your own times cannot tell five slow crews from four fast ones. Ask the people at the site about the numbers it found. It has only been tried on made-up files, not on a real site's.
- In the ranking of sites, doors and stalls are estimated from the number of trucks until you enter them, and each year is simulated on one day.
- A trial is compared with the days before it, not with a second site. Whatever else changed at the same time is part of the result.
- The business case leaves out taxes, subsidies and what equipment is still worth after five years. How fast driverless trucks come is your choice, not a forecast.
- Each year is simulated on one or two sample days. Use it to compare plans and to know which quotes to ask for, not as a budget.
