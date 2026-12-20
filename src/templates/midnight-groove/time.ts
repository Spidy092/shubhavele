// Calendar dates belong to the venue, including tracks that roll into tomorrow.
export function wallTime(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23',
  }).formatToParts(instant);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

// Convert a datetime-local value to the corresponding instant without assuming
// the viewer's offset. Reject spring-forward gaps instead of silently moving them.
export function localInstant(value: string, zone: string) {
  const target = Date.parse(value + ':00Z');
  if (!Number.isFinite(target)) return;
  let candidate = target;
  for (let i = 0; i < 3; i++) {
    const observed = wallTime(new Date(candidate), zone);
    if (observed === value) return new Date(candidate);
    candidate += target - Date.parse(observed + ':00Z');
  }
}

export type Track = { time: string; nextDay?: boolean };

export function programme(start: Date, zone: string, tracks: Track[]) {
  const date = wallTime(start, zone).slice(0, 10);
  const tomorrow = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
  const instants = [start];
  for (const track of tracks) {
    const instant = localInstant(`${track.nextDay ? tomorrow : date}T${track.time}`, zone);
    if (!instant || instant <= instants[instants.length - 1]) return;
    instants.push(instant);
  }
  return instants;
}

export function dateLabels(start: Date, zone: string, lang: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(lang + '-IN', { timeZone: zone, ...options }).format(start);
  return {
    date: format({ day: 'numeric', month: 'short', year: 'numeric' }),
    full: format({ dateStyle: 'full' }),
    time: format({ hour: 'numeric', minute: '2-digit', hour12: true }),
    short: format({ day: 'numeric', month: 'short' }),
    clock: format({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short', hour12: true }),
    year: format({ year: 'numeric' }),
  };
}
