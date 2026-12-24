# The business case

[Handoff](../README.md) · [Your data](your-data.md) · [Everything it does](guide.md) · [Numbers and limits](numbers.md) · [Fleet Link](fleet-link.md)

![Make the case: five years next to doing nothing, with what to buy in each year](case.jpg)

The last step is called **Make the case**. You say who you are and how fast driverless trucks will come. Handoff then simulates the next five years, tries every purchase in every year, and keeps those that earn back their price.

With the default inputs, for a conventional site with 40 trucks a day that goes from 5% to 70% driverless:

| | Keep it as it is | What is free | People and doors | **Step by step** | All at once |
|---|---:|---:|---:|---:|---:|
| Money to buy | $0 | $0 | $322k | **$3.3M** | $3.3M |
| To run it for five years | $14M | $13M | $14M | **$6.5M** | $5.1M |
| Cost of each truck it handles | $214 | $200 | $225 | **$149** | $128 |
| Better off after five years | | $917k | -$691k | **$4.3M** | $5.7M |
| Pays back in | | | Not in five years | **2.6 years** | 2.0 years |
| Most you are behind at any time | $0 | $0 | $691k | **$1.7M** | $3.3M |
| Trucks held past free time, year 5 | 43% | 18% | 9% | **7%** | 7% |

- **Doing nothing has a price.** Running costs rise from $2.7M to $3.0M a year, and by year 5 almost half of the trucks wait past their free time.
- **It starts with what is free.** Fewer trucks in the busy hours, and crews that start when the work is there, save $917,000 before anything is bought. The plan is still worth $3.3M more than a site that has done this. [More below](#what-can-you-fix-for-free).
- **Most of the plan does not depend on driverless trucks.** Seven of nine steps are worth it even if none ever come. The other two are marked, with the share of driverless trucks from which they pay.
- **It says what could go wrong.** Trucks come two years late, everything costs half more, robots work a quarter slower: the plan still pays. If only half of the staff saving comes true, $190,000 is left, so check that number first.
- **It is tried in the busiest weeks too.** With a quarter more trucks and the people of a usual week, 4% of trucks are held in year 5, and 75% if nothing changes. Where the plan gets too tight, it says how many staff hours to book for those weeks. How much busier they are is an assumption until you load a file. Then it shows how busy your busiest day was.
- **It is fair to people.** The options without robots get the best hours for every crew too, not only the plan. Otherwise the robots would get the credit for a better roster.
- **It says what waiting costs.** The same purchases, each one a year later, leave $2.4M less after the same five years.
- **Machines do not get the credit for people.** At a busy site, other booking times or more people and doors can bring a good part of the gain by themselves. Then the summary says how much. If most trucks are stuck before anything changes, it asks you to make the site like yours first, because no saving counted from there would be real.
- **It says how wrong it can be.** For each machine it shows the slowest it may work and the most it may cost before the plan is better off without it. That is the number to get into a contract.
- **It also says no.** When nothing earns back its price, the answer is "Do not buy anything yet", with the purchase that comes closest and the price at which it would be worth it.
- **Your own file comes first.** Load a gate log and see when trucks wait, what that costs, and which carriers are held more often than others at the same hours. Nothing is simulated for that. [More below](your-data.md#your-trucks-today).
- **You can check it before you believe it.** Upload when your trucks came and left, and Handoff shows whether its trucks take as long as yours did. [More below](your-data.md#does-the-model-behave-like-your-site).
- **It says which site goes first.** With the trucks of several sites in one file, it makes a plan for each and shows where a limited amount of money does the most. [More below](#which-site-first).
- **It checks if the trial worked.** After the first purchase, load the days before and since. Handoff says if it helped, or if it was chance or just fewer trucks. [More below](#did-it-work).
- **You take it to the meeting.** One click makes a business case that prints on four pages: the answer, the options with the risks, the next steps, and where every figure is from. A spreadsheet has every option and year, and a link opens the same case with the same prices on somebody else's computer.
- **You can start on Monday.** The next steps come with three papers, filled in from the plan. A list to walk your yard with, for what no simulation can see. A request for a price for suppliers, which leaves out what you would pay at most. And terms for the handoff with the trucking company. A fourth one [asks carriers for prices](your-data.md#which-loads-go-first) on the routes that can go driverless first.

## Three businesses to try it with

They are made up, and typical. Each one has a problem, a site and a question. You find them under **Start from**.

![The step "Start from": a grocer, a trucking company and a terminal operator, each with a problem](businesses.jpg)

| | The problem | The first answer | If nothing changes | The five-year case |
|---|---|---|---|---|
| **A grocer** with 52 trucks a day, most of them cold | One truck in three is held past two hours, and the carriers send the bill | Another time for 10 trucks a day, one sorter less, and six crews early and four late in place of five all day take it from 33% to 8%, and save $970 a day. Nothing is bought | 58% of trucks held by year 5 | $3.4M in, back in 2.6 years |
| **A trucking company** with 26 of its own trucks a day on a 280-mile route | Drivers have to rest, and an hour at the site is an hour off the road | 15 driverless trucks do the work of 25 | 41% of trucks held by year 5 | $2.3M in, back in 1.6 years |
| **A terminal operator** that handles 40 trucks a day for others | Driverless fleets ask for a price, and nobody knows what a truck costs | $235 a truck as the site runs today | 72% of trucks held by year 5 | $134 a truck pays for staff, fees and the whole plan in five years. Rent and profit come on top |

Doing nothing gets worse every year in all three. Careful trucks without a driver wait at a door like any other truck, and need an inspection before they leave.

The costs follow from who you are. A shipper pays the fee when a truck is held too long. A carrier pays for every hour its trucks spend on site. A terminal operator also gets the least it should charge.

![The case of the terminal operator: what a truck costs today, and what to charge at least](terminal.jpg)

Prices are planning figures, not quotes. Each one shows its source or says that it is an assumption, and each one can be changed.

| | |
|---|---|
| ![The first page of a printed business case](business-case.jpg) | ![A list to walk the yard with, a request for a price and the terms for the handoff](papers.jpg) |
| **The business case** for your boss | **Three papers** to start with: a list for the yard, and drafts for suppliers and for the trucking company |

## What can you fix for free?

Before anybody buys a robot, somebody should ask what other booking times and shifts would do. Handoff tries limits on how many trucks are booked in an hour, when the shift starts, how many people work, and crews that start at different times. Nothing is bought.

![Six of 40 trucks get another time, which cuts the trucks held past free time from 29% to 11%](free.jpg)

At the conventional site, moving 6 of 40 trucks out of the morning cuts the share of trucks held past free time by half, with the same people. Five crews from 06:00 and three from 14:00 in place of four all day, with one sorter less, take it to 11%, and the day costs $880 less. The crews still work 64 hours a day between them. It holds on days it was not worked out from: over 40 other sample days, the trucks held go from 30% to 11% and the day costs $870 less. One click saves the list of trucks to call, with the old and the new time of each. It works the same with your own file.

## Which site first?

Nobody can get every site ready at once. With a **Site** column in the file, Handoff finds what each site is like today, makes a five-year plan for each one, and puts them in the order in which a dollar brings back the most. Then you say how much money there is, and it picks the sites that make the best use of it.

![Five made-up sites in order, with a line that shows what each amount of money brings](sites.jpg)

Any site opens as its own business case with one click. The ranking prints on one page. **Your data** has a made-up company with five sites to try it with. In that company the second-smallest site comes before a bigger one, and the smallest should not buy anything yet.


## Did it work?

After a trial everybody has an opinion. Load a file with the days before and since the change, say which day it started, and Handoff compares them.

![The made-up trial: trucks held on each day before and since the change, with a dashed line for what would have happened without it](trial.jpg)

In the made-up trial above, trucks held fell from 41% to 19%. That looks like 22 points, but there were also fewer trucks. Only 11 points come from the change, and with 95% certainty it is between 2 and 20.

- **It tells success from chance.** Each day is one measurement. When the answer could still be chance it says "Too early to say", and about how many more days would tell.
- **It puts a value on it.** With the price and the staff hours before and since, it shows what the change is worth in a year and when it pays for itself. Truck time counts only once it is more than chance.
- **It plans the trial, too.** Before there is a file, it shows what the first purchases of your plan should change, and how many weeks it takes to see it. Some save people and leave truck times as they are, so waiting for shorter truck times would tell you nothing.

The result prints on one page.
