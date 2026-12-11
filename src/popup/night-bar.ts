import { MINUTE_OF_DAY_RANGE } from '../shared/settings';
import { byId, text, timeOfDay } from './words';

/** The two ends of a night, in minutes after midnight. */
export interface Night {
  from: number;
  until: number;
}

export const DAY = MINUTE_OF_DAY_RANGE.max + 1;

const STEP = 15;
const THUMB = 20;
const SCALE_HOURS = [0, 6, 12, 18, 24];
const ENDS = ['from', 'until'] as const;

const bar = byId('night-bar');
const thumbs = { from: byId<HTMLInputElement>('schedule-start'), until: byId<HTMLInputElement>('schedule-end') };
const labels = { from: byId('start-label'), until: byId('end-label') };
const times = { from: byId('start-time'), until: byId('end-time') };
const shown: Night = { from: 0, until: 0 };

let dragged: keyof Night | undefined;

for (const end of ENDS) {
  thumbs[end].max = String(DAY);
  thumbs[end].step = String(STEP);
  thumbs[end].addEventListener('input', () => {
    shown[end] = thumbs[end].valueAsNumber;
    paint();
  });
}
byId('night-scale').append(...SCALE_HOURS.map(hourMark));
bar.addEventListener('pointerdown', grab);
bar.addEventListener('pointermove', (event) => dragTo(event.clientX));
bar.addEventListener('lostpointercapture', drop);

/** Shows a night on the bar: the sun's, which stays put, or the user's own, whose ends they can move. */
export function showNight(night: Night, bySun: boolean): void {
  for (const end of ENDS) {
    const thumb = thumbs[end];
    thumb.disabled = bySun;
    if (end === dragged) continue;
    const leftAtDayEnd = night[end] === 0 && thumb.valueAsNumber === DAY;
    shown[end] = leftAtDayEnd ? DAY : night[end];
    thumb.valueAsNumber = shown[end];
  }
  labels.from.textContent = text(bySun ? 'sunset' : 'scheduleStart');
  labels.until.textContent = text(bySun ? 'sunrise' : 'scheduleEnd');
  paint();
}

function paint(): void {
  const { from, until } = shown;
  const never = from % DAY === until % DAY;
  bar.classList.toggle('overnight', never || from > until);
  bar.style.setProperty('--from', String(never ? 0 : from / DAY));
  bar.style.setProperty('--until', String(never ? 0 : until / DAY));
  for (const end of ENDS) {
    times[end].textContent = timeOfDay(shown[end] % DAY);
    thumbs[end].setAttribute('aria-valuetext', times[end].textContent);
  }
}

function grab(event: PointerEvent): void {
  if (event.button !== 0 || thumbs.from.disabled) return;
  const at = minutesAt(event.clientX);
  dragged = Math.abs(at - shown.from) <= Math.abs(at - shown.until) ? 'from' : 'until';
  bar.setPointerCapture(event.pointerId);
  event.preventDefault();
  thumbs[dragged].focus();
  dragTo(event.clientX);
}

function dragTo(x: number): void {
  const thumb = dragged && thumbs[dragged];
  if (!thumb || thumb.valueAsNumber === minutesAt(x)) return;
  thumb.valueAsNumber = minutesAt(x);
  thumb.dispatchEvent(new Event('input'));
}

function drop(): void {
  const thumb = dragged && thumbs[dragged];
  dragged = undefined;
  thumb?.dispatchEvent(new Event('change'));
}

/** The time of day under a point of the bar, to the nearest step. */
function minutesAt(x: number): number {
  const { left, width } = bar.getBoundingClientRect();
  const share = Math.min(1, Math.max(0, (x - left - THUMB / 2) / (width - THUMB)));
  return Math.round((share * DAY) / STEP) * STEP;
}

function hourMark(hour: number): HTMLElement {
  const mark = document.createElement('span');
  mark.textContent = new Date(2000, 0, 1, hour).toLocaleTimeString(chrome.i18n.getUILanguage(), { hour: 'numeric' });
  return mark;
}
