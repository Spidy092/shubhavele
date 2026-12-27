// Local draft illustration only. The actual offer, quote and collection remain
// separate server-side operations; a disabled draft cannot sell tickets.
const positive = x => Number.isSafeInteger(x) && x > 0;
const nonnegative = x => Number.isSafeInteger(x) && x >= 0;
const bound = BigInt(Number.MAX_SAFE_INTEGER);
const money = (value, currency, precision) => {
  const digits = value.toString().padStart(precision + 1, '0');
  return currency + ' ' + (precision ? digits.slice(0, -precision) + '.' + digits.slice(-precision) : digits);
};

export function registrationDraftFeeIllustration(limits, ticketMinor, capacity) {
  const l = limits;
  if (!l || typeof l.currency !== 'string' || !/^[A-Z]{3}$/.test(l.currency) ||
      !nonnegative(l.precision) || l.precision > 9 || !nonnegative(l.feeMinor) ||
      !['attendee', 'organizer'].includes(l.feePayer) || !['per_ticket', 'per_registration'].includes(l.feeBasis) ||
      !positive(l.minTicketMinor) || !positive(l.maxTicketMinor) ||
      !positive(ticketMinor) || ticketMinor < l.minTicketMinor || ticketMinor > l.maxTicketMinor ||
      !positive(l.quantityLimit) || !positive(l.maxCapacity) ||
      !positive(capacity) || capacity < l.quantityLimit || capacity > l.maxCapacity) return null;
  const examples = [];
  for (const quantity of new Set([1, l.quantityLimit])) {
    const subtotal = BigInt(ticketMinor) * BigInt(quantity);
    const fee = BigInt(l.feeMinor) * BigInt(l.feeBasis === 'per_ticket' ? quantity : 1);
    const guest = subtotal + (l.feePayer === 'attendee' ? fee : 0n);
    // Match existing quote arithmetic's safe monetary range, never approximate.
    if ([subtotal, fee, guest].some(n => n > bound)) return null;
    const label = quantity === 1 ? '1 ticket' : quantity + ' tickets';
    examples.push(label + ': ticket amount ' + money(subtotal, l.currency, l.precision) +
      ', platform fee ' + money(fee, l.currency, l.precision) +
      (l.feePayer === 'attendee' ? ' paid by guest' : ' paid by organizer') +
      '; guest total ' + money(guest, l.currency, l.precision));
  }
  return 'Illustration using these draft values only (not a final price or payment): ' + examples.join('. ') + '.';
}
