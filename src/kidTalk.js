// What Mia and Leo say on the way to school, as subtitles. The game calls say(event)
// when something happens; they only talk when they aren't already, and fill the
// quiet with ordinary school-morning chatter. Each line also sets how scared their
// faces look in the mirror: 0 fine, 1 worried, 2 scared.
import { KIDS } from './kids.js';

const LINES = {
  start: [['Mia', 'I have a spelling test today.'], ['Leo', 'Can we have the radio on?'], ['Mia', "Leo, put your seatbelt on."]],
  swig: [['Mia', 'What are you drinking?'], ['Leo', 'Is that juice?'], ['Mia', 'It smells funny in here.'], ['Mia', 'You said you would stop doing that.'], ['Leo', 'Can I have some?'], ['Mia', "You're not supposed to drink and drive."]],
  drunk: [['Mia', 'Why is the car wobbling?'], ['Leo', 'I feel sick.'], ['Mia', "You're scaring me."], ['Leo', 'Your eyes look weird.'], ['Mia', 'Can we just walk?'], ['Leo', 'Why are you driving funny?']],
  fast: [['Leo', 'Too fast! Too fast!'], ['Mia', 'Slow down, please!'], ['Mia', "We're not even late!"]],
  hit: [['Leo', 'Ow! My head!'], ['Mia', 'What was that?!'], ['Mia', 'My arm hit the door.'], ['Leo', 'I want to go home.']],
  tree: [['Mia', 'That was a TREE!'], ['Leo', 'You hit a tree!']],
  police: [['Leo', 'Are those police?'], ['Mia', 'Just stop the car. Please.'], ['Leo', 'Are we in trouble?']],
  near: [['Mia', "There's my school!"], ['Leo', 'I can see the bus!']],
  out: [['Mia', 'Where are you going?'], ['Leo', "Don't leave us in here!"], ['Mia', 'Please just stay in the car!']],
  shots: [['Mia', 'Get back in the car!'], ['Leo', 'Make it stop!'], ['Mia', 'Leo, get down!'], ['Leo', "Please don't!"]],
  // A question and its answer (pair): the cop parked across from the house.
  dumb: [['Leo', 'Is that policeman asleep?'], ['Mia', "I think he's eating a donut."]],
  idle: [['Leo', 'Are we late?'], ['Mia', 'Today is show-and-tell.'], ['Leo', 'I forgot my lunch.'], ['Mia', 'Can you sign my permission slip?'], ['Leo', 'Mia keeps touching me.'], ['Mia', 'Are you okay?'], ['Leo', 'Who is picking us up later?']],
};
const MOOD = { start: 0, idle: 0, near: 0, swig: 1, drunk: 1, fast: 1, hit: 2, tree: 2, police: 2, out: 2, shots: 2, dumb: 0 };
const COLOR = Object.fromEntries(KIDS.map((k) => [k.name, k.tie || '#7fe0a0']));

// "Dad, stop!": now and then (a minute apart, three times a run at most, so it doesn't
// nag) one of them begs him to stop, and a moment later the other says something true
// about drunk driving, which shows on screen with its source (Hud.fact). LEVELS come
// as the BAC meter passes that level; the rest go in order, carrying on from one run
// to the next. Figures are from NHTSA's drunk-driving page (2024 data), its 2023 crash
// summary (DOT HS 813 762) and CDC's child passenger page, checked December 2026.
// {other} is the kid who just begged.
const PLEAS = [
  "Dad, stop! Drunk driving isn't safe!",
  'Daddy, please stop drinking! You could crash!',
  "Pull over, Dad. It's not safe!",
  'Stop it, Daddy! You could hurt somebody!',
  'You promised you would never drink and drive!',
];
const LEVELS = [
  { at: 0.08, say: "You're too drunk to drive. That's against the law!", fact: 'Driving at 0.08 BAC or higher is illegal in every US state. In Utah the limit is 0.05.', src: 'NHTSA' },
  { at: 0.15, say: "You can't even drive straight anymore!", fact: 'At 0.15 BAC: substantial impairment in vehicle control, in attention to driving, and in taking in what you see and hear.', src: 'NHTSA' },
];
const FACTS = [
  { say: 'My teacher said drunk driving kills somebody every 44 minutes!', fact: 'About 32 people die in drunk-driving crashes in the US every day: one every 44 minutes.', src: 'NHTSA, 2024' },
  { say: 'One in four kids who die in car crashes, there was a drunk driver.', fact: '1 in 4 children killed in US traffic crashes in 2023 died in a drunk-driving crash (253 of 1,019).', src: 'NHTSA' },
  { say: 'Even a little drink makes it hard to steer. My teacher said.', fact: 'Even at 0.05 BAC, under the legal limit, drivers lose coordination, have trouble steering and react slower to emergencies.', src: 'NHTSA' },
  { say: '{other}, keep your seatbelt on!', fact: 'Of children killed riding with a drunk driver, half were not buckled up. With drivers who had not been drinking: 36%.', src: 'CDC' },
  { say: 'People die even when the driver only had a little bit!', fact: 'In 2024, 2,028 people died in crashes where a driver had a BAC of 0.01 to 0.07, under the legal limit.', src: 'NHTSA' },
  { say: 'Almost a third of car crash deaths are drunk drivers!', fact: 'About 30% of all US traffic deaths involve drunk drivers.', src: 'NHTSA' },
  { say: 'You keep going over the lines!', fact: 'At 0.10 BAC drivers struggle to stay in their lane and to brake in time.', src: 'NHTSA' },
  { say: 'A DUI costs like ten thousand dollars!', fact: 'A first DUI can cost upwards of $10,000 in fines and legal fees.', src: 'NHTSA' },
  { say: 'You could go to jail for driving drunk with us in the car!', fact: 'Most US states add extra penalties for a DUI with a child in the car.', src: '' },
  { say: "Coffee won't fix it, Dad. Only time does.", fact: "Only time sobers you up. Coffee, food and cold showers don't lower your BAC.", src: '' },
];
// Seconds between one "Dad, stop" and the next (a new BAC level can come sooner),
// from the plea to the fact, and how many a run.
const FACT_GAP = 60, LEVEL_GAP = 40, FACT_DELAY = 2.6, MAX_FACTS = 3;

export class KidTalk {
  constructor(hud) {
    this.hud = hud;
    this.factI = 0; // these two carry on across runs, so a replay brings new facts
    this.pleaI = 0;
    this.reset();
  }
  reset() {
    this.cool = 1.5; // until they can talk again
    this.idle = 12; // until they fill a silence
    this.next = {}; // round-robin index per event
    this.mood = 0;
    this.moodT = 0;
    this.once = new Set();
    this.factT = FACT_GAP - 30; // the first "Dad, stop" about half a minute in
    this.facts = 0; // said this run
    this.levels = new Set(); // BAC levels they've told him about this run
    this.then = null; // the fact half of a "Dad, stop", waiting to be said
    this.hud.fact('');
  }
  // force: talk over whatever they were saying (a crash). once: only the first time.
  say(ev, { force = false, once = false } = {}) {
    if (once && this.once.has(ev)) return false;
    if (this.cool > 0 && !force) return false;
    const pool = LINES[ev];
    const i = this.next[ev] = ((this.next[ev] ?? Math.floor(Math.random() * pool.length)) + 1) % pool.length;
    const [who, text] = pool[i];
    if (force) this.then = null; // a crash: they forget what they were going to say
    this.line(who, text, MOOD[ev]);
    this.once.add(ev);
    return true;
  }
  line(who, text, mood) {
    this.hud.kidLine(who, text, COLOR[who]);
    if (this.onSay) this.onSay(who);
    this.cool = 4.5;
    this.idle = 13 + Math.random() * 7;
    this.mood = Math.max(this.mood, mood);
    this.moodT = 7;
  }
  // Called with each shot. If it's time, one of them begs him to stop and the other
  // follows with a fact; returns whether they did.
  fact(bac) {
    const crossed = LEVELS.filter((l) => bac >= l.at && !this.levels.has(l.at));
    if (this.facts >= MAX_FACTS || this.then || this.cool > 0 || this.factT < (crossed.length ? LEVEL_GAP : FACT_GAP)) return false;
    let f;
    if (crossed.length) {
      for (const l of crossed) this.levels.add(l.at);
      f = crossed[crossed.length - 1];
    } else f = FACTS[this.factI++ % FACTS.length];
    const a = Math.random() < 0.5 ? 'Mia' : 'Leo', b = a === 'Mia' ? 'Leo' : 'Mia';
    this.line(a, PLEAS[this.pleaI++ % PLEAS.length], 1);
    this.then = { t: FACT_DELAY, who: b, text: f.say.replace('{other}', a), f, mood: 1 };
    this.factT = 0;
    this.facts++;
    return true;
  }
  // A question and the other one's answer, once a run.
  pair(ev) {
    if (this.once.has(ev) || this.cool > 0 || this.then) return false;
    const [[a, q], [b, r]] = LINES[ev];
    this.line(a, q, MOOD[ev]);
    this.then = { t: 2.4, who: b, text: r, f: null, mood: MOOD[ev] };
    this.once.add(ev);
    return true;
  }
  // base: how scared they are anyway (from BAC). Returns the mood to show.
  update(dt, base) {
    this.cool -= dt;
    this.idle -= dt;
    this.factT += dt;
    if (this.then && (this.then.t -= dt) <= 0) {
      const { who, text, f, mood } = this.then;
      this.then = null;
      this.line(who, text, mood);
      if (f) this.hud.fact(f.fact, f.src);
    }
    if ((this.moodT -= dt) <= 0 && this.mood > base) {
      this.mood--;
      this.moodT = 5;
    }
    this.mood = Math.max(this.mood, base);
    if (this.idle <= 0) this.say(base ? 'drunk' : 'idle');
    return this.mood;
  }
}
