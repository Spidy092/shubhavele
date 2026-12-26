// Read-only section compatibility projection. Manifest information is provided
// by the caller; this module does not establish authorization or publication.
import { SECTION_TYPES } from '../../workers/shared/invitations.mjs';

const MAX_SECTIONS = 32;
const types = new Set(SECTION_TYPES);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value, key);
const exact = (pattern, value) => typeof value === 'string' && pattern.exec(value)?.[0] === value;
const validTemplateId = value => typeof value === 'string' && value.length > 0 && value.trim() === value;
const validSectionId = value => exact(/^[A-Za-z0-9_-]{1,80}$/, value);

/**
 * Sections are normalized rows with explicit id/type/enabled. Other fields
 * are neither read nor changed. A complete matching manifest is an explicit
 * allowlist; omitted types are incompatible only in that case. Unknown /
 * invalid results are not a preview decision; preserve all source positions.
 */
export function projectSectionCompatibility(input) {
  const sections = record(input) ? input.sections : undefined;
  const retainedIndices = Array.isArray(sections)
    ? Array.from({ length: sections.length }, (_, index) => index)
    : [];
  const invalid = () => ({
    status: 'invalid', retainedIndices, visibleIndices: [], rows: [],
    addableTypes: [], remainingGlobalSlots: null,
  });
  if (!record(input) || !validTemplateId(input.templateId) || !Array.isArray(sections) || sections.length > MAX_SECTIONS) return invalid();
  const seen = new Set();
  const normalizedRows = [];
  for (let index = 0; index < sections.length; index++) {
    const row = sections[index];
    if (!own(sections, index) || !record(row) || !own(row, 'id') || !own(row, 'type') || !own(row, 'enabled') ||
        !validSectionId(row.id) || seen.has(row.id) || !types.has(row.type) || typeof row.enabled !== 'boolean') return invalid();
    seen.add(row.id);
    normalizedRows.push({ index, id: row.id, type: row.type, enabled: row.enabled });
  }
  const remainingGlobalSlots = MAX_SECTIONS - sections.length;
  const unknown = () => ({
    status: 'unknown', retainedIndices, visibleIndices: [],
    rows: normalizedRows.map(row => ({ ...row, support: 'unknown', visible: false })),
    addableTypes: [], remainingGlobalSlots,
  });
  const manifest = input.manifest;
  if (manifest == null) return unknown();
  if (!record(manifest)) return invalid();
  if (!own(manifest, 'complete') || manifest.complete !== true) return unknown();
  if (!own(manifest, 'templateId') || !validTemplateId(manifest.templateId)) return invalid();
  if (manifest.templateId !== input.templateId) return unknown();
  const supportedTypes = manifest.sectionTypes;
  if (!own(manifest, 'sectionTypes') || !Array.isArray(supportedTypes) || supportedTypes.length > SECTION_TYPES.length) return invalid();
  const supported = new Set();
  for (let index = 0; index < supportedTypes.length; index++) {
    const type = supportedTypes[index];
    if (!own(supportedTypes, index) || !types.has(type) || supported.has(type)) return invalid();
    supported.add(type);
  }
  const rows = normalizedRows.map(row => {
    const compatible = supported.has(row.type);
    return { ...row, support: compatible ? 'supported' : 'incompatible', visible: compatible && row.enabled };
  });
  return {
    status: 'ready', retainedIndices, visibleIndices: rows.filter(row => row.visible).map(row => row.index), rows,
    addableTypes: remainingGlobalSlots > 0 ? SECTION_TYPES.filter(type => supported.has(type)) : [],
    remainingGlobalSlots,
  };
}
