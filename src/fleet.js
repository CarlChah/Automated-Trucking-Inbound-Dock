// What the site means for the trucks that serve it: how many are needed to bring every load along a route and drive back.
export const HOURS = { drive: 11, window: 14 }; // US limits for one driver a day: 11 h at the wheel, all of it within 14 h of starting work

// miles: one way. speed: mph, stops on the road included. site: minutes at each end. usable: % of the day a truck can work.
// Without a driver a truck can go around the clock. With one it stops when the driver's day is over. The weekly limit is left out, which favours the driver.
export function tripsADay({ miles, speed, site, usable, driver }) {
  const road = (2 * miles) / speed,
    round = road + (2 * site) / 60,
    always = (24 * usable) / 100 / round;
  return driver ? Math.min(always, HOURS.drive / road, HOURS.window / round) : always;
}

export const trucksNeeded = ({ loads, ...trip }) => loads / tripsADay(trip);
