# Use your own data

[Handoff](../README.md) · [The business case](business-case.md) · [Everything it does](guide.md) · [Numbers and limits](numbers.md) · [Fleet Link](fleet-link.md)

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
| From | | Where the load comes from: a place, a supplier or a route |
| Miles | | How far that is, one way. Kilometers if the header says so |
| Status | | Bookings that were cancelled or missed are left out |
| Site | | Which of your sites the truck came to, if there are several |

A file can cover up to a year. Days with less than half of the usual trucks, such as weekends, are left out when Handoff plans, and the days it simulates come from the whole file. A template with these columns is in the tool.

If nobody has set the doors and stalls yet and the file has too many trucks for them, Handoff makes the site bigger to fit and says so. The largest site it simulates has 12 doors, enough for about 100 trucks a day. For a bigger one, **Your trucks today** and **Which loads first?** still count every truck, and for the other answers you send one building or one group of doors.

## Your trucks today

A file with real arrivals and departures has answers in it before anything is simulated. The first page after the upload shows how many trucks stay past free time and what that costs, at which hours of which days, how many trucks are on site at once, and what to do with it.

![The made-up month: a map of the week with the hours when trucks wait, the trucks on site through the day, and one carrier that is held more often than others at the same hours](today.jpg)

A carrier that always comes at ten waits longer because of ten o'clock. So each carrier is put next to the other trucks that came at the same hours, and only a difference that is almost certainly not chance is named. The page prints on one sheet, and the carriers go to a spreadsheet.

**List for the bills** has every truck that stayed too long, to hold next to what its carrier charges for waiting. A truck that comes early waits for its booking first, and [most agreements](https://nexasphere.io/blog/detention-and-lumper-accessorials-how-to-audit-a-carrier-invoice-line) start the clock at the booking, not at the gate. In the made-up month, that takes $80 a day off. Trucks that came more than 30 minutes late are marked, because a wait that the carrier caused itself is usually not covered. Your own agreement decides.

**Get answers**, then **Your trucks today** has a made-up month to try all of it with.

## Plan one day

The other pages are about how a site is run. This one is about tomorrow. Handoff runs the day 24 times, with other trucks early, late or in trouble each time, and shows for every truck how often it stayed too long.

![Every truck of one day as a block in the hour it is booked, before and after four calls](day.jpg)

Then it looks for the few trucks that are in everybody's way. On the first sample day at the conventional site, four calls take the trucks that stay too long from 16 to 7 out of 40. The truck to call is not always one that waits: sometimes it is the one that holds up the others. A carrier says no? **It cannot move** looks for another truck. A driverless truck needs no call: it gets its new slot over the fleet link. Next to the calls it says what one more crew would do, from when to when, and what the day then costs. Trucks that take too long to unload at any hour are listed too, with what to ask for instead.

**Day sheet** prints every truck with its time, door and unloading, and has room to write down when each one came and left. That list is the file that "Your trucks today" reads.

### Every evening, by itself

The same answer comes without the page, for a scheduled job. It needs [Node.js](https://nodejs.org) 20 or newer and nothing else, and the files do not leave the computer. Try it with the two made-up files in [examples](../examples):

```
$ node cli.js tonight examples/tomorrow.csv --like examples/gate-log.csv

2026-11-02: 10 of 34 trucks will probably stay too long. Two calls make it 4
Too long is more than 2 hours. The day then costs $400 less. Two trucks take that long to
unload at any hour.

  Call Boreal Logistics about 02-08
    Come at 20:15, not at 08:15.
  Call Summit Haulage about 02-12
    Come at 19:15, not at 09:15.
  Or bring in one more crew from 06:00 to 14:00
    Trucks that stay too long: 8. With the wages, the day costs $228 more.

A site that fits the times in gate-log.csv: 6 doors, 5 crews, open 06:00 to 22:00.
```

`--like` learns the crews and the time at the gate from last month's gate log, so the plan is for your site and not for a sample. `--site` takes the link from **Share** in the tool, or a few settings such as `"doors=9"`. `--print day-sheet.html` also writes the day sheet for the dock, ready to print or to mail. `--json` gives the calls and the door of every truck to another program. `today`, `routes` and `case` answer three more questions the same way, each with its own page to print, and `node cli.js --help` lists everything.

## Which loads go first?

Nobody makes a whole site driverless in one day. It starts with a few routes, and this page says which ones.

![Eight routes in order, each with the hours on the road with a driver and without, and the trucks it takes](lanes.jpg)

A driver has to stop for ten hours after eleven at the wheel. So a load from 780 miles away takes 25 hours with a driver and 14 without, and the route needs 10 trucks and not 18. Handoff puts the routes with the most hours at the wheel first. Routes under 150 miles keep their driver: they are mostly streets, and the driver is home at night. Then it runs your site while one route after the other changes over, and says how many it can take before something has to change.

No miles in the file? Type them in on the page. **Ask for prices** makes a sheet to send to carriers that run driverless trucks: your routes, what your site offers, and eight things to ask. It says nothing about what a load should cost, because nobody publishes that yet. What it does show you is how much driver pay is in those miles today.

## Does the model behave like your site?

A plan is only as good as the model behind it. When the file says when each truck really came and left, Handoff looks for the crews, their speed and the time at the gate that give the same times on site. It uses every other day for that, and then compares itself with your trucks on days it has not used.

![The check with the made-up week: time on site in the file next to time on site in the model, and the site it found](match.jpg)

It says so when the model does not fit, or when it is right on average but does not know which trucks take long. The site it found can be used as today's site in the business case.

No file at hand? **Your data** has a made-up week at a busy site to try it with.

With several sites in the file, [the ranking](business-case.md#which-site-first) says which one to get ready first. After a change at the site, [the comparison](business-case.md#did-it-work) says if it worked.
