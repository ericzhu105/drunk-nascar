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
  idle: [['Leo', 'Are we late?'], ['Mia', 'Today is show-and-tell.'], ['Leo', 'I forgot my lunch.'], ['Mia', 'Can you sign my permission slip?'], ['Leo', 'Mia keeps touching me.'], ['Mia', 'Are you okay?'], ['Leo', 'Who is picking us up later?']],
};
const MOOD = { start: 0, idle: 0, near: 0, swig: 1, drunk: 1, fast: 1, hit: 2, tree: 2, police: 2, out: 2, shots: 2 };
const COLOR = Object.fromEntries(KIDS.map((k) => [k.name, k.tie || '#7fe0a0']));

export class KidTalk {
  constructor(hud) {
    this.hud = hud;
    this.reset();
  }
  reset() {
    this.cool = 1.5; // until they can talk again
    this.idle = 12; // until they fill a silence
    this.next = {}; // round-robin index per event
    this.mood = 0;
    this.moodT = 0;
    this.once = new Set();
  }
  // force: talk over whatever they were saying (a crash). once: only the first time.
  say(ev, { force = false, once = false } = {}) {
    if (once && this.once.has(ev)) return false;
    if (this.cool > 0 && !force) return false;
    const pool = LINES[ev];
    const i = this.next[ev] = ((this.next[ev] ?? Math.floor(Math.random() * pool.length)) + 1) % pool.length;
    const [who, text] = pool[i];
    this.hud.kidLine(who, text, COLOR[who]);
    if (this.onSay) this.onSay(who, ev);
    this.once.add(ev);
    this.cool = 4.5;
    this.idle = 13 + Math.random() * 7;
    this.mood = Math.max(this.mood, MOOD[ev]);
    this.moodT = 7;
    return true;
  }
  // base: how scared they are anyway (from BAC). Returns the mood to show.
  update(dt, base) {
    this.cool -= dt;
    this.idle -= dt;
    if ((this.moodT -= dt) <= 0 && this.mood > base) {
      this.mood--;
      this.moodT = 5;
    }
    this.mood = Math.max(this.mood, base);
    if (this.idle <= 0) this.say(base ? 'drunk' : 'idle');
    return this.mood;
  }
}
