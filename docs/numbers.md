# Numbers and limits

[Handoff](../README.md) · [The business case](business-case.md) · [Your data](your-data.md) · [Everything it does](guide.md) · [Fleet Link](fleet-link.md)

## Four sites, the same trucks

The same 40 trucks a day through four sites, averaged over ten simulated days with the default inputs. [A test](../test/docs.test.js) compares this table, the business case and the main numbers in the README with what the tool says today:

| | Conventional site | First driverless lane | Driverless hub | Lights-out hub |
|---|---:|---:|---:|---:|
| Driverless trucks | 0% | 40% | 80% | 100% |
| Truck time on site | 96 min | 1 h 48 | 49 min | 44 min |
| Trucks held past 2 h free time | 30% | 36% | 1% | 0% |
| From truck gate to a leaving van | 2 h 51 | 2 h 35 | 2 h 51 | 3 h 05 |
| Vans leaving on time | 89% | 88% | 96% | 93% |
| Staff hours a day | 208 | 200 | 96 | 20 |
| Cost a day | $9,190 | $9,250 | $6,800 | $4,620 |

- **Driverless trucks make an unchanged site slower.** They wait at a door like any other truck, then need an inspection before they can leave.
- **Dropping the trailer is what frees the truck.** Time on site falls by half, and arrivals can spread over the night.
- **Somebody or something has to connect the trailer.** With nobody in the cab, the air and power lines need a robot arm or a person. If the driverless hub sends that person home at night, trucks wait up to 8 hours and the average visit grows from 49 minutes to over 4 hours. A person day and night fixes it for about $800 a day more than robot arms.
- **Careful driving is not what slows a site down.** Self-driving trucks that move slower, keep more room and stop for people add about a minute to a 49-minute visit. The inspection before they leave takes 30.
- **Loads going out need dropped trailers.** Loading 40% of the emptied trailers again adds an hour to every visit at the conventional site. At the lights-out hub it adds nothing, because a truck leaves with a trailer that was loaded before it came.
- **A quick site means fewer trucks.** On a 240-mile route, 19 driverless trucks do the work of 34 with one driver each. They can run around the clock, and an extra hour at each end costs almost four more trucks.
- **The best set-up is often smaller, not bigger.** For the driverless hub, the built-in search meets every target with 4 doors instead of 6 and cuts the daily cost by about half.

## Is the engine right?

Some sites are so simple that the answer has been known since the 1930s. The [tests](../test/theory.test.js) strip Handoff down to such a site, let trucks come at random, and compare. The formula is Crommelin's from 1932, for a line in front of several servers that take equally long for everybody.

| Mean wait | Handoff | Theory |
|---|---:|---:|
| At a gate that is busy 30% of the time | 2.0 min | 2.0 min |
| At a gate that is busy 50% of the time | 5.0 min | 4.7 min |
| For one of 2 crews, busy 60% of the time | 19.6 min | 19.1 min |
| For one of 4 crews, busy 70% of the time | 13.2 min | 12.3 min |
| For one of 6 crews, busy 80% of the time | 15.3 min | 14.7 min |

Handoff is a little higher because its trucks also have to drive around each other. On the four full sites, counting the trucks on site minute by minute gives the same average as Little's law, within 1%.

This says that the arithmetic holds. Whether the model fits your site is another question, and that is what the check against your own arrival and departure times is for.

## Where the defaults come from

| Input | Default | Basis |
|---|---|---|
| Staffed gate check-in | 5 min | [3 to 10 min per truck](https://www.supplychainbrain.com/technology/all-technology/blog/15882626/whats-actually-working-in-yard-automation-and-whats-just-hype), from a gate-automation vendor |
| Automated gate check-in | 0.5 min | [Under 20 s](https://www.supplychainbrain.com/technology/all-technology/blog/15882626/whats-actually-working-in-yard-automation-and-whats-just-hype) (vendor) and [about 3 s at a Loblaw site](https://www.freightwaves.com/news/a-look-at-how-loblaw-and-eaigle-are-bringing-automated-gates-to-a-national-distribution-network), rounded up |
| Connecting or disconnecting a trailer | 4 or 3 min | Planning assumption for the whole step: legs, lines and a test. Robot arms that connect the air lines [have been shown on autonomous yard trucks](https://www.truckinginfo.com/10215315/isee-unveils-auto-coupling-system-for-autonomous-yard-trucks). No published time for them was found |
| Launch inspection | 30 min | CVSA's [no-defect inspection before dispatch](https://cvsa.org/news/new-enhanced-cmv-inspection-program/); [30 to 40 min](https://smartloads.io/blog/who-loads-unloads-driverless-trucks) reported. Assumed here to apply to every departure |
| Free time | 2 h | The usual detention threshold. Drivers were [detained at 39% of stops](https://ttnews.com/articles/atri-driver-detention-2023) in 2023, and at 56% with a refrigerated trailer |
| When the clock for waiting starts | On arrival. In the list for the bills: at the booking, when a truck comes early | [Most agreements](https://nexasphere.io/blog/detention-and-lumper-accessorials-how-to-audit-a-carrier-invoice-line) start it at the appointment, and so does the clause [FreightWaves](https://www.freightwaves.com/news/understanding-detention-pay-clauses) explains |
| Case robot, loose cases | 600/h | [600 to 800 an hour](https://www.automate.org/motion-control/industry-insights/boston-dynamics-stretch-scales-in-autonomous-truck-unloading), from a robot maker |
| Warehouse wage | $26.02/h + 46% | [BLS warehousing wage](https://www.bls.gov/iag/tgs/iag493.htm) and [benefits](https://www.bls.gov/news.release/ecec.t02.htm) |
| Crew, forklift, cart and sorting rates, van size and loading time, detention rate | See the tool | Planning assumptions |
| Yard speed of self-driving trucks, extra room, stops for people, people crossing | 75% of a driver, 10 ft, 25 s, 2 to 16 an hour | Planning assumptions. No published figures were found |
| Hours for a driver | 11 h driving within 14 h | [US hours-of-service rules](https://www.fmcsa.dot.gov/regulations/hours-service/summary-hours-service-regulations). The weekly limit is left out. On the way to the site: 10 h off after 11 h of driving, and 30 min after 8 h |
| Routes that can start | 150 miles or more, 3 loads a week or more | Planning assumptions. Driverless trucks run routes of [219 miles](https://www.automate.org/ai/industry-insights/ikea-is-about-to-take-the-driver-out-of-a-219-mile-freight-run/boa) to [about 1,000](https://www.freightwaves.com/news/the-autonomous-trucks-are-coming-for-the-lane-not-necessarily-for-your-business), and each route is checked before the first one drives it alone |
| Driver pay in a mile | $1.028 | [ATRI, for 2025](https://www.trucknews.com/transportation/cost-to-operate-a-truck-hit-record-2-34-per-mile-in-2025-atri-says/1003218450/), wages and benefits |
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
- The simulation stops at the van's exit. Delivery routes are not planned. The highway only counts in the questions about fleet size and about which loads go first, and its fuel and driver costs are left out. So is what a smaller fleet saves.
- A robot arm or a person connects every trailer at the first try, in 3 to 4 minutes. A person also needs 2 minutes to walk there.
- Freight going out stands ready behind the doors. Bringing it there from storage is not simulated.
- Detention is charged the same way for driverless trucks as for trucks with a driver.
- Sorting is modeled as a flow of pallets, not parcel by parcel.
- A carrier may not agree to another booking time, and a store may need its freight in the morning. Handoff does not know either.
- People may not agree to other hours either, and a late shift may cost more. Handoff pays the same wage at any hour. Only unloading crews get their own hours. Forklift drivers and sorters stay on the whole shift. The five-year plan only looks at how many crews come early and how many late.
- "Plan one day" counts how often a truck stays too long in 24 simulated versions of the day. The calls are found on other versions than the ones that are shown. It is as good as the site in Set up, so match that to your own times first. It has not been compared with a real site's day.
- "Which loads first?" knows the miles, not the road. Driverless trucks run in some states and mostly in good weather, so ask the carrier which of your routes it can drive. The driver pay counts the loaded miles only, and it is not a saving.
- "Your trucks today" shows what happened, not why. A carrier that is held longer may have harder loads.
- The check against your own times cannot tell five slow crews from four fast ones. Ask the people at the site about the numbers it found. It has only been tried on made-up files, not on a real site's.
- In the ranking of sites, doors and stalls are estimated from the number of trucks until you enter them, and each year is simulated on one day.
- A trial is compared with the days before it, not with a second site. Whatever else changed at the same time is part of the result.
- The business case leaves out taxes, subsidies and what equipment is still worth after five years. That makes waiting a year look a little worse than it is, because the machines are a year younger in the end. How fast driverless trucks come is your choice, not a forecast.
- Each year is simulated on one or two sample days. Use it to compare plans and to know which quotes to ask for, not as a budget.
