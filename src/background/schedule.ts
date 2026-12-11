import { lastTurn, nextWake, scheduleOf, strengthAt, type Turn } from '../shared/schedule';
import { loadSettings, STRENGTH_RANGE, type Settings } from '../shared/settings';

/** What the schedule and a pause decide between them, and the marks they leave: the last switch made and the switch-on being eased in. */
interface State {
  enabled: boolean;
  resumeAt: number;
  applied: number;
  eased: number;
}

const ALARM = 'nightguy-schedule';
const APPLIED = 'scheduleApplied';
const EASED = 'scheduleEased';
const PLAN_KEYS: (keyof Settings)[] = ['scheduled', 'scheduleStart', 'scheduleEnd', 'scheduleSun'];
const WATCHED_KEYS: (keyof Settings)[] = [...PLAN_KEYS, 'scheduleFade', 'enabled', 'resumeAt'];

let keeping: Promise<void> = Promise.resolve();

/** Whether a change to storage changes the schedule itself. */
export function changesSchedule(changes: Record<string, unknown>): boolean {
  return PLAN_KEYS.some((key) => key in changes);
}

/** Whether a change to storage is one the schedule or a pause has to answer. */
export function concernsSchedule(changes: Record<string, unknown>): boolean {
  return WATCHED_KEYS.some((key) => key in changes);
}

/** Ends a pause that is over, makes the switches the schedule has due, sets how far its fade has come and plans the next wake-up; `afresh` also undoes a switch made by hand. */
export function keepSchedule(afresh = false): Promise<void> {
  keeping = keeping.then(() => keep(afresh)).catch(() => undefined);
  return keeping;
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void keepSchedule();
});

async function keep(afresh: boolean): Promise<void> {
  const settings = await loadSettings();
  const marks = await chrome.storage.local.get([APPLIED, EASED]);
  const now = Date.now();
  const schedule = settings.scheduled ? scheduleOf(settings, Intl.DateTimeFormat().resolvedOptions().timeZone) : null;
  const before: State = {
    enabled: settings.enabled,
    resumeAt: settings.resumeAt,
    applied: Number(marks[APPLIED]) || 0,
    eased: Number(marks[EASED]) || 0,
  };
  const rested = afterPause(before, now);
  const after = schedule ? afterTurn(rested, lastTurn(schedule, now), afresh) : rested;
  const share = schedule ? strengthAt(schedule, settings.scheduleFade, now, after.eased) : 1;
  const wake = Math.min(
    after.resumeAt || Infinity,
    (schedule && nextWake(schedule, settings.scheduleFade, now, after.eased)) || Infinity,
  );

  await store(
    { ...settings, [APPLIED]: before.applied, [EASED]: before.eased },
    {
      enabled: after.enabled,
      resumeAt: after.resumeAt,
      resumeAfter: after.resumeAt ? settings.resumeAfter : 0,
      strength: Math.round(STRENGTH_RANGE.max * share),
      [APPLIED]: after.applied,
      [EASED]: after.eased,
    },
  );
  await (Number.isFinite(wake) ? chrome.alarms.create(ALARM, { when: wake }) : chrome.alarms.clear(ALARM));
}

/** The state once a pause is over: it runs out at its time, and ends early when NightGuy is switched on by hand. */
function afterPause(state: State, now: number): State {
  if (!state.resumeAt || (!state.enabled && state.resumeAt > now)) return state;
  return { ...state, enabled: true, resumeAt: 0 };
}

/** The state once the schedule's latest switch is made, if it was not before: a pause outlasts a switch-on and ends with a switch-off. */
function afterTurn(state: State, turn: Turn, afresh: boolean): State {
  if (!afresh && state.applied >= turn.at) return state;
  const marked = { ...state, applied: turn.at, eased: 0 };
  if (!turn.on) return { ...marked, enabled: false, resumeAt: 0 };
  if (state.resumeAt) return marked;
  const easesIn = !state.enabled || state.eased === turn.at;
  return { ...marked, enabled: true, eased: easesIn ? turn.at : 0 };
}

/** Writes the values that differ from what storage holds. */
async function store(held: Record<string, unknown>, wanted: Record<string, unknown>): Promise<void> {
  const changed = Object.entries(wanted).filter(([key, value]) => held[key] !== value);
  if (changed.length) await chrome.storage.local.set(Object.fromEntries(changed));
}
