import { ZONE_PLACES } from './zone-places';

export interface Place {
  latitude: number;
  longitude: number;
}

export interface Daylight {
  rise: number;
  set: number;
}

const DAY_MS = 86_400_000;
const J2000_NOON = Date.UTC(2000, 0, 1, 12);
const EARTH_TILT = 23.4397;
const SUN_ON_HORIZON = -0.833;

const sine = (degrees: number) => Math.sin((degrees * Math.PI) / 180);
const cosine = (degrees: number) => Math.cos((degrees * Math.PI) / 180);

/** Where the main city of a time zone lies, or null for a zone that names no place. */
export function placeOf(timeZone: string): Place | null {
  const found = Object.hasOwn(ZONE_PLACES, timeZone) ? ZONE_PLACES[timeZone] : undefined;
  return found ? { latitude: found[0], longitude: found[1] } : null;
}

/** When the sun rises and sets at a place on one of its calendar days (months count from 0), or null on a day it does neither. */
export function daylight({ latitude, longitude }: Place, year: number, month: number, day: number): Daylight | null {
  const days = (Date.UTC(year, month, day, 12) - J2000_NOON) / DAY_MS - longitude / 360;
  const anomaly = 357.5291 + 0.98560028 * days;
  const centre = 1.9148 * sine(anomaly) + 0.02 * sine(2 * anomaly) + 0.0003 * sine(3 * anomaly);
  const ecliptic = anomaly + centre + 180 + 102.9372;
  const noon = J2000_NOON + (days + 0.0053 * sine(anomaly) - 0.0069 * sine(2 * ecliptic)) * DAY_MS;
  const declination = Math.asin(sine(ecliptic) * sine(EARTH_TILT));
  const reach = (sine(SUN_ON_HORIZON) - sine(latitude) * Math.sin(declination)) / (cosine(latitude) * Math.cos(declination));
  if (Math.abs(reach) > 1) return null;
  const halfDay = (Math.acos(reach) / (2 * Math.PI)) * DAY_MS;
  return { rise: Math.round(noon - halfDay), set: Math.round(noon + halfDay) };
}
