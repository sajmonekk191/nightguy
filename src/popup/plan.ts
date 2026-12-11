import { nightAround, scheduleOf } from '../shared/schedule';
import { saveSettings, type Settings } from '../shared/settings';
import { placeOf } from '../shared/sun';
import { DAY, showNight, type Night } from './night-bar';
import { byId, showChoice, timeOfDay } from './words';

const TIME_KEYS = ['scheduleStart', 'scheduleEnd'] as const;
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const scheduled = byId<HTMLInputElement>('scheduled');
const hours = byId('hours');
const sheet = byId<HTMLDialogElement>('plan-sheet');
const mode = byId('plan-mode');
const bySunOption = byId<HTMLInputElement>('plan-by-sun');
const sunNote = byId('plan-sun');
const fade = byId('plan-fade');
const times = { scheduleStart: byId<HTMLInputElement>('schedule-start'), scheduleEnd: byId<HTMLInputElement>('schedule-end') };

let settings: Settings | undefined;

scheduled.addEventListener('change', () => saveSettings({ scheduled: scheduled.checked }));
hours.addEventListener('click', () => sheet.showModal());
byId('plan-done').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', (event) => {
  if (event.target === sheet && event.clientY < sheet.getBoundingClientRect().top) sheet.close();
});
mode.addEventListener('change', () => saveSettings({ scheduleSun: bySunOption.checked }));
fade.addEventListener('change', (event) => saveSettings({ scheduleFade: Number((event.target as HTMLInputElement).value) }));
for (const key of TIME_KEYS) times[key].addEventListener('change', () => changeTime(key));

/** Shows the schedule the settings hold: whether it is kept and its hours in the popup, the rest in its sheet. */
export function showPlan(latest: Settings): void {
  settings = latest;
  const sunKnown = placeOf(ZONE) !== null;
  const bySun = latest.scheduleSun && sunKnown;
  const night = bySun ? sunNight(latest) : { from: latest.scheduleStart, until: latest.scheduleEnd };

  scheduled.checked = latest.scheduled;
  hours.hidden = !latest.scheduled;
  hours.textContent = `${timeOfDay(night.from)} – ${timeOfDay(night.until)}`;
  showChoice(mode, bySun ? 'sun' : 'hours');
  showChoice(fade, String(latest.scheduleFade));
  bySunOption.disabled = !sunKnown;
  sunNote.hidden = sunKnown;
  showNight(night, bySun);
}

/** Saves the time of day an end of the night was moved to. */
function changeTime(key: (typeof TIME_KEYS)[number]): void {
  const minutes = times[key].valueAsNumber % DAY;
  if (settings && minutes !== settings[key]) void saveSettings({ [key]: minutes });
}

/** The sunset and sunrise of the night the schedule is in, or of the next one ahead. */
function sunNight(latest: Settings): Night {
  const { from, until } = nightAround(scheduleOf(latest, ZONE), Date.now());
  return { from: minuteOfDay(from), until: minuteOfDay(until ?? from) };
}

function minuteOfDay(moment: number): number {
  const at = new Date(moment);
  return at.getHours() * 60 + at.getMinutes();
}
