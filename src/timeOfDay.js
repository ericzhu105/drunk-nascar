// Morning or night. The school run and the menu are a winter morning just after
// sunrise; race night stays at night. Anything that glows at night registers its
// night and morning values here (tod), and setTime swaps them all; things built
// later pick up the current time as they register.
const entries = [];
let now = 'morning';

export function tod(obj, prop, night, morning) {
  const e = { obj, prop, night, morning };
  entries.push(e);
  put(e);
  return obj;
}
function put(e) {
  const v = e[now];
  if (v && v.isColor) e.obj[e.prop].copy(v);
  else e.obj[e.prop] = v;
}
export function setTime(t) {
  now = t;
  for (const e of entries) put(e);
}
export const timeNow = () => now;
