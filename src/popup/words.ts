export const text = (name: string, ...substitutions: string[]) => chrome.i18n.getMessage(name, substitutions);
export const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** A moment's time of day the way the browser's language writes it. */
export function clockTime(moment: number): string {
  return new Date(moment).toLocaleTimeString(chrome.i18n.getUILanguage(), { hour: 'numeric', minute: '2-digit' });
}

/** A time of day, given in minutes after midnight, written the same way. */
export function timeOfDay(minutes: number): string {
  return clockTime(new Date(2000, 0, 1, 0, minutes).getTime());
}

/** Checks the radio button that stands for a value among the ones a choice offers. */
export function showChoice(choice: HTMLElement, value: string): void {
  for (const radio of choice.querySelectorAll('input')) radio.checked = radio.value === value;
}
