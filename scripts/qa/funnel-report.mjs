// Offline, synthetic event-contract rehearsal. Not imported by a Worker or browser.
import { pathToFileURL } from 'node:url';

const channels = ['direct', 'studio'];
const schema = {
  account: { signup: ['direct'], activation: ['studio'] },
  invitation: { created: channels, draft_failed: channels },
  approval: { approved: ['studio'], revisions_requested: ['studio'], review_failed: ['studio'] },
  order: { checkout_failed: channels, payment_confirmed: channels },
  site: { publish_failed: channels, published: channels, expired: channels },
  upload: { upload_failed: channels },
  search: { no_results: channels },
  dispute: { disputed: channels },
};
const kinds = Object.keys(schema);
const factCodes = kinds.flatMap(kind => Object.keys(schema[kind]));
const bad = () => { throw new Error('Invalid synthetic fixture'); };
const positive = value => Number.isSafeInteger(value) && value > 0;
const exact = (object, keys) => object !== null && typeof object === 'object' &&
  !Array.isArray(object) && Object.keys(object).length === keys.length &&
  keys.every(key => Object.hasOwn(object, key));
const baseCounts = audience => Object.fromEntries([
  ...factCodes.filter(code => kinds.some(kind => schema[kind][code]?.includes(audience))),
  'currently_live',
].map(code => [code, 0]));

// Input is JSON (not user-created runtime objects). All handles are temporary,
// positive numeric fixture slots. Both recipient transfer and retry semantics
// are explicitly declared in the input, never inferred from a person or token.
export function summarizeSynthetic(input) {
  if (!exact(input, ['format','subjects','facts']) || input.format !== 'shv-synthetic-metrics-v1' ||
      !Array.isArray(input.subjects) || input.subjects.length > 4096 ||
      !Array.isArray(input.facts) || input.facts.length > 8192) bad();
  const index = new Map();
  const subjects = [];
  let handles = 0;
  for (const s of input.subjects) {
    if (!exact(s, ['channel','kind','handles']) || !channels.includes(s.channel) ||
        !kinds.includes(s.kind) || !Array.isArray(s.handles) || !s.handles.length ||
        (handles += s.handles.length) > 8192) bad();
    const unit = { channel:s.channel, kind:s.kind, facts:new Map() };
    for (const handle of s.handles) {
      if (!positive(handle) || index.has(handle)) bad();
      index.set(handle, unit);
    }
    subjects.push(unit);
  }
  for (const f of input.facts) {
    if (!exact(f, ['handle','revision','code']) || !positive(f.handle) ||
        !positive(f.revision) || typeof f.code !== 'string') bad();
    const u = index.get(f.handle);
    if (!u || !Object.hasOwn(schema[u.kind], f.code) || !schema[u.kind][f.code].includes(u.channel)) bad();
    // One source revision of one canonical unit can only describe one fact.
    if (u.facts.has(f.revision) && u.facts.get(f.revision) !== f.code) bad();
    u.facts.set(f.revision, f.code);
  }
  const counts = Object.fromEntries(channels.map(ch => [ch,baseCounts(ch)]));
  for (const u of subjects) {
    const out = counts[u.channel];
    for (const fact of new Set(u.facts.values())) out[fact]++;
    // A failed republish must not take down a previous live version.
    if (u.kind === 'site') {
      let newest = 0, live = false;
      for (const [rev,code] of u.facts) {
        if ((code === 'published' || code === 'expired') && rev > newest) {
          newest = rev; live = code === 'published';
        }
      }
      if (live) out.currently_live++;
    }
  }
  return { format:'shv-synthetic-counts-v1', counts };
}

async function main(args) {
  if (args.length !== 1 || args[0] !== '--synthetic') {
    process.stderr.write('Off by default. For fictional fixtures only, pass --synthetic and pipe JSON on stdin.\n');
    return 2;
  }
  try {
    const chunks = []; let bytes = 0;
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      if (bytes > 524288) bad();
      chunks.push(chunk);
    }
    const fixture = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks)));
    process.stdout.write(JSON.stringify(summarizeSynthetic(fixture)) + '\n');
    return 0;
  } catch {
    // Never echo unknown keys, data, file names or a partial aggregate.
    process.stderr.write('Invalid synthetic fixture. No report generated.\n');
    return 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
