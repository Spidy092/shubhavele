// A release destination is chosen at build time, never from a visitor request.
// Keep the pre-existing local/apex review build; omit notes on the live customer build.
export const includeInternalResearch = (target = process.env.SHUBHAVELE_PAGES_SITE_TARGET) =>
  target === undefined || target === 'apex';
