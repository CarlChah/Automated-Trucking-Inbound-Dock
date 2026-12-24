// What a self-driving vehicle is doing right now, why, and what it is watching for, in words. Everything comes from the state of the
// simulation. It shows how vehicles like these work in general, and is not the software of any truck maker.
import { CHECKS, SECURITY } from './config.js';
import { clock } from './time.js';

export const STEPS = ['Arrive', 'Prove who it is', 'Drive in', 'Back up', 'Hand over', 'Inspection', 'Leave'];
// Why a parking or docking move ends with a person helping from a distance.
const STUCK = [
  'The trailer next to its spot stands over the line.',
  'It cannot make out the lines on the ground.',
  'Something is lying in its path.',
];
const pick = (list, key) => list[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % list.length];
const num = d => +String(d?.id ?? '').replace(/\D/g, ''),
  seconds = m => `${Math.max(1, Math.round(m * 60))} s`,
  mins = m => (m < 1 ? seconds(m) : `${Math.round(m)} min`);

// near: what its sensors track, [{ name, far (ft), person }], closest first. → { step, doing, why, watch: [{ what, state, text }] }, state: 'clear' | 'watch' | 'act'
export function mind(sim, u, t, near = []) {
  const c = sim.cfg,
    move = u.move,
    on = move && t >= move.t0,
    at = on ? t - move.t0 : 0,
    back = on && move.route.backing(at),
    halt = on ? move.route.stopAt(at) : null;
  const other = near.find(n => !n.person),
    room = other ? Math.round(other.far) : null,
    gap = c.avGap ? `${c.avGap} ft more than it needs` : 'just enough room',
    wet = sim.weather(t),
    pace = Math.round(c.avPace * (wet?.pace ?? 1));
  const people = () =>
    halt
      ? { what: 'Person on foot', state: 'act', text: 'Crossing ahead. It waits until they are well clear.' }
      : { what: 'People on foot', state: 'clear', text: 'Nobody in its path. It stops for anyone who steps in.' };
  const traffic = () =>
    room != null && room < 70
      ? { what: 'Vehicles close by', state: 'watch', text: `${other.name} is ${room} ft away. It keeps ${gap}.` }
      : {
          what: 'Vehicles close by',
          state: 'clear',
          text: room != null ? `Closest is ${room} ft away.` : 'None in range.',
        };
  const link = () =>
    sim.offline()
      ? {
          what: 'Fleet link',
          state: 'act',
          text: 'Down. It may finish this move, but starts no new one without the site.',
        }
      : { what: 'Fleet link', state: 'clear', text: 'Connected. If it drops, the truck stops at the next safe spot.' };
  const sky = () =>
    wet
      ? {
          what: 'Weather',
          state: wet.hold ? 'act' : 'watch',
          text: wet.hold
            ? 'Too bad for the highway. It stays on site until it clears.'
            : `It drives at ${pace}% of a driver's speed.`,
        }
      : { what: 'Weather', state: 'clear', text: 'Dry, good visibility.' };
  const say = (step, doing, why, ...watch) => ({ step, doing, why, watch });

  if (halt)
    return say(
      back ? 3 : 2,
      'Stopped for a person',
      `Someone is crossing ahead. It stands still for ${seconds(halt.min)}, checks again, then goes on.`,
      people(),
      traffic(),
      link(),
    );
  if (move && !on)
    return say(
      2,
      'Waiting for a clear path',
      `Another vehicle is using part of its route. It starts when the whole way is free, in about ${mins(move.t0 - t)}.`,
      traffic(),
      people(),
      link(),
    );
  if (u.van) {
    if (on)
      return say(
        back ? 3 : u.st === 'leaving' ? 6 : 2,
        back
          ? `Backing into bay ${num(u.bay)}`
          : u.st === 'leaving'
            ? 'Leaving with its parcels'
            : 'Driving to its spot',
        back
          ? 'Its rear sensors line it up with the door.'
          : 'Vans drive one way around the building, so they never meet head-on.',
        people(),
        traffic(),
      );
    return say(
      4,
      u.st === 'loading' ? 'Being loaded' : 'Waiting for freight',
      u.st === 'loading'
        ? 'It cannot drive while its doors are open.'
        : 'It is called to a bay when enough freight for its route is sorted.',
      people(),
      traffic(),
    );
  }
  const connects = u.join && (u.home ? !u.towing : u.st === 'hooking');
  if (u.join?.by === 'hand') {
    const near = u.join.t1 != null;
    return say(
      connects ? 4 : 3,
      near
        ? `A person ${connects ? 'connects' : 'disconnects'} the trailer`
        : `Waiting for somebody to ${connects ? 'connect' : 'disconnect'} the trailer`,
      near
        ? 'Its brakes are locked and it cannot move until that person is clear and says so.'
        : 'It has no hands for the air and power lines. Everyone who can do it is busy or off duty.',
      {
        what: 'Person next to it',
        state: near ? 'act' : 'watch',
        text: near ? 'Between the cab and the trailer. It stays locked.' : 'Nobody yet. It looks out for them.',
      },
      link(),
    );
  }
  if (u.join?.by === 'arm')
    return say(
      connects ? 4 : 3,
      `Its robot arm ${connects ? 'connects' : 'disconnects'} the trailer`,
      connects
        ? 'The arm pushes the air and power lines on. Then it pulls against the locked trailer brakes to test the coupling.'
        : 'The legs go down first. Then the arm takes the air and power lines off, which locks the trailer brakes.',
      {
        what: 'Air pressure',
        state: 'watch',
        text: connects ? 'It moves only when the trailer brakes have air.' : 'It drops, so the trailer cannot roll.',
      },
      people(),
      link(),
    );
  if (u.home) {
    const T = u.towing,
      to = u.at;
    if (on)
      return say(
        back ? 3 : 2,
        back ? 'Backing a trailer in' : T ? `Towing trailer ${T.id}` : 'Driving to its next trailer',
        back
          ? 'It measures the trailer angle all the time, so the trailer goes where it should.'
          : `The site picks the trailer that is needed first. It drives at ${pace}% of a driver's speed.`,
        people(),
        traffic(),
        link(),
      );
    return say(
      4,
      u.task ? 'Coupling the trailer' : 'Waiting for a job',
      u.task ? 'Air and power lines are connected before it moves.' : 'No trailer needs moving right now.',
      people(),
      link(),
    );
  }
  const ahead = sim.gate.queue.indexOf(u),
    stall = u.stall ?? u.at,
    stuck = pick(STUCK, u.key);
  switch (u.st) {
    case 'planned':
    case 'scheduled':
    case 'approach':
      return say(
        0,
        'Slowing down for the gate',
        u.paced
          ? `The site asked it to come ${Math.round(u.paced)} min later, so a door is free when it gets here.`
          : `It has the ${clock(u.appt)} slot, and told the site when it would arrive.`,
        {
          what: 'Trucks waiting ahead',
          state: sim.gate.queue.length ? 'watch' : 'clear',
          text: sim.gate.queue.length
            ? `${sim.gate.queue.length} in line. It stops well behind the last one.`
            : 'The lane to the gate is empty.',
        },
        {
          what: 'Turn off the highway',
          state: 'watch',
          text: 'It slows down early, because the trucks behind it need time too.',
        },
        sky(),
        link(),
      );
    case 'gateQueue':
      return say(
        0,
        'Waiting in line for the gate',
        `${ahead > 0 ? `${ahead} truck${ahead === 1 ? ' is' : 's are'} ahead of it.` : 'It is next.'} The gate lets one truck through at a time.`,
        traffic(),
        people(),
        link(),
      );
    case 'toGate':
      return say(
        1,
        'Pulling up to the gate',
        'It stops at the line. The barrier stays shut until the checks are done.',
        { what: 'Barrier', state: 'watch', text: 'Shut. It does not move until it sees the barrier open.' },
        people(),
        traffic(),
      );
    case 'gate':
      return say(
        1,
        'Proving who it is',
        `Nobody is in the cab, so the truck signs a message and the site runs ${SECURITY[c.security].checks.length === 1 ? 'one check' : `${SECURITY[c.security].checks.length} checks`}.`,
        { what: 'Barrier', state: 'watch', text: 'Shut until every check passes.' },
        ...SECURITY[c.security].checks
          .slice(0, 3)
          .map(k => ({ what: CHECKS[k].name, state: 'watch', text: CHECKS[k].text })),
      );
    case 'flagged':
    case 'review':
      return say(
        1,
        'Held for a closer look',
        u.threat
          ? 'A check failed. A person looks at it from a distance before it may go on.'
          : 'The site sent it to a holding bay.',
        { what: 'Failed check', state: 'act', text: 'It stays in the holding bay, away from the doors.' },
        people(),
        link(),
      );
    case 'toBay':
      return say(
        2,
        'Driving to a holding bay',
        'No door is free yet, and the gate has to stay clear for the next truck.',
        people(),
        traffic(),
        link(),
      );
    case 'waiting':
      return say(
        2,
        'Waiting for a door',
        'Every door it can use is taken. The site calls it when one is free.',
        people(),
        traffic(),
        link(),
      );
    case 'toDrop':
    case 'toDoor': {
      const where = u.st === 'toDrop' ? `stall ${num(stall)}` : `door ${num(u.door)}`;
      if (!on)
        return say(
          3,
          u.assist ? 'Waiting for remote help' : 'Lowering the trailer legs',
          u.assist
            ? `${stuck} It will not guess, so a person looks through its cameras and shows it the way.`
            : 'It unhooks the trailer, then checks that the trailer stands by itself.',
          u.assist
            ? { what: 'Parking spot', state: 'act', text: stuck }
            : { what: 'Trailer', state: 'watch', text: 'It pulls away only when the legs carry the weight.' },
          people(),
          link(),
        );
      return back
        ? say(
            3,
            `Backing into ${where}`,
            'It has no driver to look out of the window, so its rear sensors watch both sides of the trailer.',
            {
              what: 'Both sides of the trailer',
              state: 'watch',
              text: room != null ? `${other.name} is closest, ${room} ft from the cab.` : 'Nothing next to it.',
            },
            people(),
            link(),
          )
        : say(
            2,
            `Driving to ${where}`,
            `The site gave it this spot and the whole way is clear. It drives at ${pace}% of a driver's speed.`,
            people(),
            traffic(),
            link(),
          );
    }
    case 'hooking': {
      const full = u.at?.unit?.full;
      return say(
        4,
        on
          ? back
            ? `Backing under ${full ? 'a loaded' : 'an empty'} trailer`
            : `Going to pick up ${full ? 'a loaded' : 'an empty'} trailer`
          : `Coupling the ${full ? 'loaded' : 'empty'} trailer`,
        full
          ? 'The site loaded this trailer while the truck was on its way, so it does not have to wait for it.'
          : 'Driving back without a trailer earns nothing, so it takes one along.',
        people(),
        traffic(),
        link(),
      );
    }
    case 'docked':
    case 'unloading':
    case 'toLoad':
    case 'loading':
    case 'pull':
      return say(
        4,
        u.st === 'unloading'
          ? 'Standing still while it is unloaded'
          : u.st === 'loading'
            ? 'Standing still while it is loaded'
            : u.st === 'toLoad'
              ? 'At the door, waiting for a load to take back'
              : 'At the door, waiting for unloading',
        'Its brakes are locked and it cannot move while anyone is in the trailer.',
        { what: 'People in the trailer', state: 'watch', text: 'It stays locked until the door reports closed.' },
        link(),
      );
    case 'padQueue':
      return say(
        5,
        'Waiting for an inspection spot',
        `Every departure needs an inspection of ${Math.round(c.launchMin)} min, and all ${c.pads} spots are taken.`,
        traffic(),
        people(),
      );
    case 'toPad':
      return say(
        5,
        'Driving to the inspection spot',
        'It may not go back on the highway without an inspection.',
        people(),
        traffic(),
        link(),
      );
    case 'launchCheck':
      return say(
        5,
        'Being inspected',
        `A trained inspector checks brakes, tires, lights and sensors. That takes ${Math.round(c.launchMin)} min.`,
        { what: 'Truck health', state: 'watch', text: 'One open fault and it stays here.' },
        { what: 'Inspector next to it', state: 'watch', text: 'It is locked until the inspector signs off.' },
        sky(),
      );
    case 'held':
      return say(5, 'Holding for the weather', 'It may not drive on the highway in this weather.', sky(), link());
    case 'leaving':
      return say(
        6,
        'Going back to the highway',
        'It joins the road only when the gap in traffic is long enough for a loaded truck.',
        { what: 'Gap in traffic', state: 'watch', text: 'It needs a longer gap than a car does.' },
        people(),
        sky(),
      );
    default:
      return say(4, 'Standing still', 'Nothing for it to do right now.', people(), link());
  }
}
