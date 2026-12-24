# Example files

Both are made up. They show what a file can look like, and let you try Handoff without your own data.

- `gate-log.csv`: four weeks at one site, with the time every truck really came and left.
- `tomorrow.csv`: the bookings for the next Monday at the same site.

In the tool:

1. Load `gate-log.csv` under **Your data**. "Your trucks today" says who waits, when, and what it costs.
2. Press **Set the model up like my site**, then **Use it as my site**.
3. Load `tomorrow.csv` and open **Plan one day**. It says who to call tonight, and prints the day sheet.

The same from the command line, for a job that runs every evening. [Node.js](https://nodejs.org) 20 or newer is all it needs.

```bash
node cli.js today examples/gate-log.csv
node cli.js tonight examples/tomorrow.csv --like examples/gate-log.csv --print day-sheet.html
```
