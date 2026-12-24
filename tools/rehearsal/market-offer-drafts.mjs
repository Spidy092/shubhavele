// Private/offline only. These requests are consumed by the synthetic price ledger.
// This module has no production route, storage, checkout or activation dependency.
const requireShape = (value, fields) => {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== fields.length ||
      !fields.every(field => Object.hasOwn(value, field))) {
    throw new TypeError('Unexpected catalogue fields');
  }
};

const safePositive = value => Number.isSafeInteger(value) && value > 0;
const optionalLimit = value => value === null || safePositive(value);
const approvedScope = 'listed-amounts-billing-bases-and-non-null-limits';
const offerFields = [
  'id', 'reviewLabel', 'family', 'billingBasis', 'amountPaisa',
  'storageBytes', 'photoCount', 'trialDays', 'hostingDays',
  'guestAccessDays', 'retentionDays', 'seatCount',
];

export function validateMarketOfferDrafts(catalog) {
  requireShape(catalog, [
    'schemaVersion', 'catalogId', 'state', 'ownerDecision',
    'currency', 'taxTreatment', 'publicDisplay', 'liveCheckout', 'offers',
  ]);
  requireShape(catalog.ownerDecision, ['approvedOn', 'scope']);
  const {approvedOn} = catalog.ownerDecision;
  const idMatch = typeof catalog.catalogId === 'string' &&
    /^market-offers-(\d{4}-\d{2}-\d{2})-(r[1-9]\d{0,3})$/.exec(catalog.catalogId);
  const date = new Date(approvedOn + 'T00:00:00Z');
  if (catalog.schemaVersion !== 1 || catalog.state !== 'private-draft' ||
      catalog.currency !== 'INR' || catalog.taxTreatment !== null ||
      catalog.publicDisplay !== false || catalog.liveCheckout !== false ||
      !idMatch || idMatch[1] !== approvedOn ||
      !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== approvedOn ||
      catalog.ownerDecision.scope !== approvedScope ||
      !Array.isArray(catalog.offers) || catalog.offers.length === 0) {
    throw new TypeError('Invalid private catalogue');
  }

  const ids = new Set();
  for (const offer of catalog.offers) {
    requireShape(offer, offerFields);
    const {id, reviewLabel, family, billingBasis, amountPaisa, storageBytes, photoCount, trialDays} = offer;
    if (typeof id !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,45}[a-z0-9])?$/.test(id) || ids.has(id) ||
        typeof reviewLabel !== 'string' || reviewLabel.trim() !== reviewLabel || !reviewLabel || reviewLabel.length > 80 ||
        !offerFields.slice(5).every(key => optionalLimit(offer[key]))) {
      throw new TypeError('Invalid offer identity or limits');
    }
    ids.add(id);
    const trial = family === 'studio' && billingBasis === 'trial';
    const valid = trial
      ? amountPaisa === 0 && [storageBytes, photoCount, trialDays].every(safePositive)
      : safePositive(amountPaisa) && trialDays === null && (
        (family === 'invitation' && billingBasis === 'one-time') ||
        (family === 'studio' && billingBasis === 'monthly' && safePositive(storageBytes)) ||
        (family === 'event-media' && billingBasis === 'per-event' && safePositive(photoCount))
      );
    if (!valid) throw new TypeError('Invalid price, basis or required cap');
  }
  return true;
}

export function marketPriceDraftCommand(catalog, offerId) {
  validateMarketOfferDrafts(catalog);
  const offer = catalog.offers.find(entry => entry.id === offerId);
  if (!offer) throw new RangeError('Unknown private offer');
  if (offer.billingBasis === 'trial') throw new RangeError('Trial is not a payable price');
  // Use a private namespace that cannot become a public product ID. Actual
  // authorization, policy limits, audit, and draft creation stay in the ledger.
  const day = catalog.ownerDecision.approvedOn;
  const revision = catalog.catalogId.split('-').at(-1);
  return {
    product: 'fixture-market-' + offer.id,
    reason: 'fixture-market-draft-import',
    operation: 'fixture-market-' + day + '-' + revision + '-' + offer.id,
    version: 'fixture-market-' + day + '-' + revision,
    amountPaisa: offer.amountPaisa,
  };
}
