// Follow one load: a guided tour through the site, from the highway to the van that takes the freight away.
// It runs the day once to find a good truck and when each thing happens to it, then plays those moments.
import { CASES, CHECKS, SECURITY } from '../config.js';
import { SITE } from '../site.js';
import { clock } from '../time.js';
import { minutes } from './dom.js';

const SHOWN = 0.35; // how much of the unloading is played
const AWAY = 1.2; // min after the gate that a leaving truck is still worth watching
const HOLD = 1.4; // seconds a step stays on screen after its last moment

// make: returns a fresh simulation of the day on screen. from: the time now. → { id, steps } or null when no truck fits.
export function planTour(make, from) {
  const run = make();
  run.finish(1.75 * 1440);
  const vanOf = u => {
    // the first van with freight from this truck that starts loading once a good part of it is off the trailer
    const box = (u.dropped ?? u).tl,
      vans = run.lastMile.vans
        .filter(v => v.tl.out && !v.empty && v.freight?.some(f => f.key === u.key))
        .sort((a, b) => a.tl.start - b.tl.start);
    const later = vans.filter(v => v.tl.start > box.start + box.need * SHOWN + 5);
    // not one that backs in while the truck itself drives off, because the tour can only watch one of them
    const apart = v => !u.tl.out || v.tl.start - 1 > u.tl.out + AWAY || v.tl.start < u.tl.out - 1;
    return later.find(apart) ?? later[0] ?? vans[vans.length - 1];
  };

  const rank = u => {
    // lower is better: daylight, soon, a truck that drops its trailer, no odd events, and freight that moves on quickly
    const a = u.tl.arrive,
      van = vanOf(u),
      end = van?.tl.out ?? (u.dropped ?? u).tl.unloaded;
    return (
      (a < 7 * 60 || a > 15 * 60 ? 600 : 0) +
      (a < from ? 90 : 0) +
      (u.driverless ? 0 : 2000) +
      (u.dropped ? 0 : 200) +
      (u.assist ? 60 : 0) +
      (u.type === 'dry' ? 0 : 60) +
      (end - a) +
      (run.lastMile.share && !van ? 900 : 0)
    );
  };
  const u = run.trucks
    .filter(u => u.scored && !u.stranger && !u.threat && !u.failed && u.tl.arrive >= 0 && (u.dropped ?? u).tl.unloaded)
    .sort((a, b) => rank(a) - rank(b))[0];
  if (!u) return null;

  // Walk through its day in small steps and note when each state begins.
  const van = vanOf(u),
    sim = make(),
    c = sim.cfg,
    seen = {},
    tr = sim.trucks.find(x => x.key === u.key),
    end = Math.max(van?.tl.out ?? 0, (u.dropped ?? u).tl.unloaded, u.tl.out ?? 0) + 1;
  let tow = null,
    couple = null; // how a self-driving yard tractor gets its trailer connected
  for (let t = u.tl.arrive - 1; t <= end; t += 0.1) {
    sim.advance(t);
    seen[tr.st] ??= { t };
    // Leaving ends when it is far down the road, and parking when it stands still, because its trailer is disconnected after that.
    const ends =
      tr.st === 'leaving'
        ? sim.posAt(tr, t).x <= SITE.gateOut - 290
        : ['toDrop', 'hooking'].includes(tr.st) && !tr.move;
    if (!ends) seen[tr.st].to = t;
    const d = tr.dropped;
    if (d) {
      const k = `box ${d.st}`;
      seen[k] ??= { t };
      seen[k].to = t;
      if (d.st === 'fetching') tow ??= { id: d.tow?.id, door: d.door?.id };
      if (d.st === 'fetching' && d.tow) tow.id = d.tow.id;
      const T = d.st === 'fetching' && !d.tow && sim.tractors.find(T => T.task === d);
      if (T?.join) {
        couple ??= { id: T.id, asked: t };
        if (T.join.t1) Object.assign(couple, T.join);
      }
    }
  }
  const auto = u.driverless,
    robot = c.autoYard,
    box = u.dropped ?? u,
    door = run.doors.find(d => d.visits.some(v => v.u === box)),
    by = door?.visits.find(v => v.u === box)?.by,
    bay = van?.bay,
    half = Math.round(c.lastMile),
    steps = [];
  const add = (id, title, text, t0, t1, secs, cam, more = {}) => {
    if (t0 != null && t1 > t0) steps.push({ id, title, text, t0, t1, secs, cam, ...more });
  };
  const checks = SECURITY[c.security].checks.map(k => CHECKS[k].name),
    inspect = Math.round(c.launchMin);

  add(
    'road',
    'On the road',
    auto
      ? c.link
        ? `${u.id} drives itself. On the way it shared when it will arrive${u.paced ? `, and the site asked it to come ${Math.round(u.paced)} minutes later, so it does not wait for a door` : `, and the site kept its ${clock(u.appt)} slot`}.`
        : `${u.id} drives itself. It is booked for ${clock(u.appt)}.`
      : `${u.id} is booked for ${clock(u.appt)}, with ${u.pallets} pallets on board.`,
    u.tl.arrive - 0.35,
    u.tl.arrive,
    6,
    { ride: u.key },
  );
  add(
    'gate',
    'Who are you?',
    auto
      ? `Nobody is in the cab to show papers. The truck signs one message, and the site checks it before the gate opens.`
      : `The driver checks in at the gate. That takes about ${c.autoGate ? 'half a minute' : `${c.gateManual} minutes`}.`,
    u.tl.arrive,
    u.tl.gate,
    8,
    { view: 'gate' },
    { checks: auto ? checks : null },
  );
  if (u.dropped)
    add(
      'park',
      'Parking on its own',
      auto
        ? `It backs its trailer into a stall. This is what its laser scanner sees on the way.`
        : 'The driver backs the trailer into a stall and unhooks it.',
      u.tl.gate,
      seen.toDrop?.to,
      13,
      { [auto ? 'sensors' : 'ride']: u.key },
    );
  else
    add(
      'dock',
      'Backing into a door',
      auto
        ? 'A door is free, so it backs in on its own. This is what its laser scanner sees.'
        : 'The driver backs into the door and waits there until the trailer is empty.',
      seen.toDoor?.t,
      seen.toDoor?.to,
      13,
      { [auto ? 'sensors' : 'ride']: u.key },
    );
  if (seen.hooking)
    add(
      'hook',
      'Not leaving empty-handed',
      u.full
        ? 'It picks up a trailer that is already loaded for the way back.'
        : 'It picks up an empty trailer to take along.',
      seen.hooking.t,
      seen.hooking.to,
      7,
      { ride: u.key },
    );
  if (seen.leaving)
    add(
      'leave',
      'Back on the road',
      `${inspect && auto ? `Brakes, lights and sensors were inspected on the launch pad, which took ${inspect} minutes. ` : ''}The truck is on its way again ${minutes(u.tl.out - u.tl.arrive)} after it came.`,
      seen.leaving.t,
      seen.leaving.to,
      9,
      { ride: u.key },
    );
  if (couple?.t1 && couple.by !== 'driver')
    add(
      'couple',
      'Who connects the trailer?',
      couple.by === 'arm'
        ? 'There is no driver to connect the air and power lines. A robot arm behind the cab does it.'
        : `There is no driver to connect the air and power lines, so a person walks up to do it. ${couple.t0 - couple.asked > 5 ? `The tractor waited ${minutes(couple.t0 - couple.asked)} for that.` : 'A robot arm could take over this job.'}`,
      couple.t0,
      couple.t1,
      8,
      { close: couple.id },
    );
  if (tow)
    add(
      'yard',
      robot ? 'The yard drives itself' : 'A yard tractor takes over',
      `${robot ? 'A self-driving yard tractor' : 'A yard tractor'} brings the trailer to door ${+tow.door.slice(1)}.`,
      couple?.t1 ?? seen['box fetching'].t,
      seen['box fetching'].to,
      10,
      { ride: tow.id },
    );
  if (box.tl.start != null)
    add(
      'unload',
      'Unloading',
      `A ${by?.robot ? 'robot' : 'crew'} unloads ${box.type === 'floor' ? `${count(u.pallets * CASES)} loose boxes` : `${u.pallets} pallets`} in ${minutes(box.tl.need)}. ${half === 100 ? 'All of it goes straight out again.' : half ? `${half}% goes straight out again, and the rest goes into storage.` : 'All of it goes into storage.'}`,
      box.tl.start,
      box.tl.start + box.tl.need * SHOWN,
      9,
      { door: door && { x: door.wx, y: door.wy, nx: door.nx, ny: door.ny } },
    );
  if (van) {
    const robots = c.sortRobots,
      people = c.sorters;
    add(
      'sort',
      'Sorted by route',
      `${robots && people ? 'Robots and people sort' : robots ? 'Robots carry' : 'People sort'} every parcel to the bay of the van that will deliver it.`,
      Math.max(box.tl.start + box.tl.need * SHOWN, van.tl.start - 8),
      van.tl.start - 0.95,
      8,
      { sort: bay?.x ?? 186 },
    );
    add(
      'van',
      'Into the van',
      `Van ${van.id} ${c.fleet === 'auto' ? 'backs in by itself' : 'backs in'} and takes ${Math.round(van.load * CASES)} parcels for one round.`,
      van.tl.start - 0.95,
      Math.min(van.tl.start + 1.4, van.tl.out),
      9,
      { bay: bay?.x ?? 186 },
    );
    add(
      'out',
      'Out for delivery',
      `${minutes(van.tl.out - u.tl.arrive)} after the truck came to the gate, parcels from its load are out for delivery.`,
      van.tl.out,
      van.tl.out + 0.9,
      9,
      { [c.fleet === 'auto' ? 'sensors' : 'ride']: van.key },
    );
  }
  steps.sort((a, b) => a.t0 - b.t0);
  const list = [];
  // the clock never runs back
  for (const s of steps) {
    const last = list[list.length - 1];
    if (last && s.t0 < last.t1 && s.t0 - last.t0 > (last.t1 - last.t0) / 2) {
      last.secs *= (s.t0 - last.t0) / (last.t1 - last.t0);
      last.t1 = s.t0;
    }
    if (last && s.t0 < last.t1) {
      if (s.t1 - last.t1 < 0.2) continue;
      s.t0 = last.t1;
    }
    list.push(s);
  }
  return { id: u.id, key: u.key, arrive: u.tl.arrive, steps: list, i: 0, hold: 0, van: van?.id };
}

const count = n => Math.round(n).toLocaleString('en-US');

// Moves the tour's clock. → the new time, or null when it is time for the next step.
export function stepTour(tour, t, dt) {
  const s = tour.steps[tour.i],
    next = Math.min(s.t1, t + (dt * (s.t1 - s.t0)) / s.secs);
  if (next >= s.t1) {
    tour.hold += dt;
    if (tour.hold > HOLD) return null;
  }
  return next;
}

export const tourSpeed = s => ((s.t1 - s.t0) * 60) / s.secs;
