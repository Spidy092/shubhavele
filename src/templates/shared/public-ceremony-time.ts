// Date/time validation for the two public fictional ceremony sample editors.
const dateKey = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata' });

function instantOf(day: string, time: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith('0000') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
  const instant = `${day}T${time}:00+05:30`;
  const parsed = new Date(instant);
  if (!Number.isFinite(parsed.getTime()) || dateKey.format(parsed) !== day) return;
  return instant;
}

export function validatePublicCeremonyDateTime(day: string, rawTime: string) {
  const minute = /^((?:[01]\d|2[0-3]):[0-5]\d)(?::00(?:\.0{1,3})?)?$/.exec(rawTime);
  const time = minute && minute[0] === rawTime ? minute[1] : undefined;
  // Keep the original roundtrip for valid minutes; independently check the day
  // only when the time is invalid. Do not return a noon fallback instant.
  const instant = time !== undefined ? instantOf(day, time) : undefined;
  const validDay = time !== undefined ? !!instant : !!instantOf(day, '12:00');
  const dayError = validDay ? '' : 'Enter a valid date in IST.';
  const timeError = time === undefined ? 'Enter a valid time in IST to the minute.' : '';
  return { time, instant, dayError, timeError };
}

export function pairedPublicCeremonyField(name: string, count: number): string | undefined {
  const pair = /^(date|time)-(0|[1-9]\d*)$/.exec(name);
  if (!pair || pair[0] !== name || !Number.isSafeInteger(count) || count < 0) return;
  const index = Number(pair[2]);
  if (!Number.isSafeInteger(index) || index >= count) return;
  return `${pair[1] === 'date' ? 'time' : 'date'}-${index}`;
}
