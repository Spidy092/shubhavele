// Local REQ-004/005 evidence proposal. Not imported by the app or any Worker.
const REF = "f2ff56146e3ec447d8a73fe6efbec5878d7f0370";
const freeze = value => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

const FIELDS = {
  title: { kind: "text", maxLength: 160, requiresValueForGuestRender: true },
  celebrants: { kind: "text", maxLength: 180 },
  description: { kind: "text", maxLength: 1400 },
  eventDate: { kind: "local-date" },
  eventTime: { kind: "local-time" },
  venue: { kind: "text", maxLength: 260 },
  address: { kind: "text", maxLength: 720 },
  mapUrl: { kind: "https-url" },
  coverImageAlt: { kind: "text", maxLength: 240 },
  coverImageAssetId: { kind: "existing-invitation-upload-reference" },
};
const SECTIONS = ["text", "image", "text-image", "schedule", "story", "dress-code", "travel", "gallery", "note"];
const observed = (id, category, layout, motif, demoOpening, demoLanguages, ceremonies) => freeze({
  manifestVersion: 1,
  templateId: id,
  category,
  baseCommit: REF,
  snapshotPins: { template: 1, schema: 1, renderer: 1 },
  sourceDemo: { version: 1, openingDeclared: demoOpening, languagesDeclared: demoLanguages },
  savedRenderer: { layout, motif, authoringOpeningParity: "not-verified" },
  ownerControls: {
    fields: FIELDS,
    sections: { types: SECTIONS, maximum: 32, supportsVisibility: true, supportsOrderedInstances: true },
    structuredCeremonies: ceremonies ? {
      maximum: 32,
      fields: ["id", "enabled", "title", "date", "time", "timeZone", "venue"],
      timeRequiresDateAndNamedZone: true,
    } : null,
  },
  review: {
    status: "engineering-proposal-only",
    rights: "not-assessed-here",
    demoAssetsApprovedByThisProposal: [],
    productionLanguagesApprovedByThisProposal: [],
    canGrantPublication: false,
  },
});
const PROPOSALS = new Map([
  ["woodland-birthday", observed("woodland-birthday", "birthday", "storybook", "leaf", "book", ["en"], false)],
  ["naadu", observed("naadu", "wedding", "letter", "rail", "envelope", ["en", "kn"], true)],
]);

function exact(actual, expected) {
  if (!expected || typeof expected !== "object") return Object.is(actual, expected);
  if (!actual || typeof actual !== "object" || Array.isArray(actual) !== Array.isArray(expected)) return false;
  if (Array.isArray(expected) && actual.length !== expected.length) return false;
  if (!Array.isArray(actual) && ![Object.prototype, null].includes(Object.getPrototypeOf(actual))) return false;
  const keys = Object.keys(expected);
  return Reflect.ownKeys(actual).length === Reflect.ownKeys(expected).length &&
    keys.every(key => Object.hasOwn(actual, key) && exact(actual[key], expected[key]));
}

/** Reads an observation, not a template permission or runtime capability lookup. */
export function readTemplateProposal(templateId) {
  return PROPOSALS.get(templateId) ?? null;
}

/** Validates the two pinned observations only. This is not a general manifest authoring validator. */
export function validateTemplateProposal(candidate) {
  const reference = readTemplateProposal(candidate?.templateId);
  if (!reference || !exact(candidate, reference)) throw new TypeError("Unsupported or changed manifest proposal");
  return reference;
}
