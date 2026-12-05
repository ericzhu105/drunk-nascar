// What Mia and Leo say on the way to school, as subtitles. The game calls say(event)
// when something happens; they only talk when they aren't already, and fill the
// quiet with chatter about their first day of preschool (Eric, 2026-12-04: "make the
// kids say first day of school lines"). Each line also sets how scared their faces
// look in the mirror: 0 fine, 1 worried, 2 scared.
import { KIDS } from './kids.js';

const LINES = {
  start: [['Mia', "I can't wait to meet my teacher!"], ['Leo', 'I have new shoes for my first day!'], ['Mia', 'Do you think our class has a hamster?']],
  swig: [['Mia', 'What are you drinking?'], ['Leo', 'Is that juice?'], ['Mia', 'It smells funny in here.'], ['Mia', 'You said you would stop doing that.'], ['Leo', 'Can I have some?'], ['Mia', "You're not supposed to drink and drive."], ['Mia', "Not today, Daddy. It's our first day!"]],
  drunk: [['Mia', 'Why is the car wobbling?'], ['Leo', 'I feel sick.'], ['Mia', "You're scaring me."], ['Leo', 'Your eyes look weird.'], ['Mia', 'Can we just walk?'], ['Leo', 'Why are you driving funny?'], ['Mia', "I don't want to be late on our first day."], ['Leo', 'I just want to go to school.']],
  fast: [['Leo', 'Too fast! Too fast!'], ['Mia', 'Slow down, please!'], ['Mia', "We're not even late!"]],
  hit: [['Leo', 'Ow! My head!'], ['Mia', 'What was that?!'], ['Mia', 'My arm hit the door.'], ['Leo', 'I want to go home.']],
  tree: [['Mia', 'That was a TREE!'], ['Leo', 'You hit a tree!']],
  police: [['Leo', 'Are those police?'], ['Mia', 'Just stop the car. Please.'], ['Leo', 'Are we in trouble?'], ['Mia', 'Are we going to miss our first day?']],
  near: [['Mia', "There's our new school!"], ['Leo', "It's so big! I can see the bus!"]],
  out: [['Mia', 'Where are you going?'], ['Leo', "Don't leave us in here!"], ['Mia', 'Please just stay in the car!']],
  shots: [['Mia', 'Get back in the car!'], ['Leo', 'Make it stop!'], ['Mia', 'Leo, get down!'], ['Leo', "Please don't!"]],
  // A question and its answer (pair): the cop parked across from the house.
  dumb: [['Leo', 'Is that policeman asleep?'], ['Mia', "I think he's eating a donut."]],
  idle: [['Leo', 'Will my teacher be nice?'], ['Mia', "I'm going to make a new friend today."], ['Leo', 'What if nobody plays with me?'], ['Mia', 'Do we get cubbies with our names on?'], ['Leo', 'Is there nap time at preschool?'], ['Mia', 'Leo, we can sit together at snack time.'], ['Leo', "I'm a little scared of school."], ['Mia', 'Are you okay?'], ['Leo', 'Will you pick us up after school?']],
};
const MOOD = { start: 0, idle: 0, near: 0, swig: 1, drunk: 1, fast: 1, hit: 2, tree: 2, police: 2, out: 2, shots: 2, dumb: 0 };
const COLOR = Object.fromEntries(KIDS.map((k) => [k.name, k.tie || '#7fe0a0']));

// "Dad, stop!": now and then (the first about 10 s in, then 45 s apart, three times a run
// at most, so it doesn't nag) one of them begs him to stop. When the BAC meter has just
// passed a LEVEL, the other one says so a moment later. (They used to follow up with a
// fact about drunk driving on screen: Eric, 2026-12-04, "remove the facts".)
const PLEAS = [
  "Dad, stop! Drunk driving isn't safe!",
  'Daddy, please stop drinking! You could crash!',
  "Pull over, Dad. It's not safe!",
  'Stop it, Daddy! You could hurt somebody!',
  'You promised you would never drink and drive!',
];
const LEVELS = [
  { at: 0.08, say: "You're too drunk to drive. That's against the law!" },
  { at: 0.15, say: "You can't even drive straight anymore!" },
];
// Seconds between one "Dad, stop" and the next (a new BAC level can come sooner),
// from the plea to the other one's reply, and how many a run.
const PLEA_GAP = 45, LEVEL_GAP = 30, REPLY_DELAY = 1.8, MAX_PLEAS = 3;

export class KidTalk {
  constructor(hud) {
    this.hud = hud;
    this.pleaI = 0; // carries on across runs, so a replay starts with a new plea
    this.reset();
  }
  reset() {
    this.cool = 1.5; // until they can talk again
    this.idle = 12; // until they fill a silence
    this.next = {}; // round-robin index per event
    this.mood = 0;
    this.moodT = 0;
    this.once = new Set();
    this.pleaT = PLEA_GAP - 8; // the first "Dad, stop" comes with the shot about 10 s in
    this.pleas = 0; // said this run
    this.levels = new Set(); // BAC levels they've told him about this run
    this.then = null; // the other one's reply, waiting to be said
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
  // Called with each shot. If it's time, one of them begs him to stop (and if the BAC
  // just passed a level, the other one says so); returns whether they did.
  plead(bac) {
    const crossed = LEVELS.filter((l) => bac >= l.at && !this.levels.has(l.at));
    if (this.pleas >= MAX_PLEAS || this.then || this.cool > 0 || this.pleaT < (crossed.length ? LEVEL_GAP : PLEA_GAP)) return false;
    const a = Math.random() < 0.5 ? 'Mia' : 'Leo', b = a === 'Mia' ? 'Leo' : 'Mia';
    this.line(a, PLEAS[this.pleaI++ % PLEAS.length], 1);
    if (crossed.length) {
      for (const l of crossed) this.levels.add(l.at);
      this.then = { t: REPLY_DELAY, who: b, text: crossed[crossed.length - 1].say, mood: 1 };
    }
    this.pleaT = 0;
    this.pleas++;
    return true;
  }
  // A question and the other one's answer, once a run.
  pair(ev) {
    if (this.once.has(ev) || this.cool > 0 || this.then) return false;
    const [[a, q], [b, r]] = LINES[ev];
    this.line(a, q, MOOD[ev]);
    this.then = { t: 2.4, who: b, text: r, mood: MOOD[ev] };
    this.once.add(ev);
    return true;
  }
  // base: how scared they are anyway (from BAC). Returns the mood to show.
  update(dt, base) {
    this.cool -= dt;
    this.idle -= dt;
    this.pleaT += dt;
    if (this.then && (this.then.t -= dt) <= 0) {
      const { who, text, mood } = this.then;
      this.then = null;
      this.line(who, text, mood);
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
