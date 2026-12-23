import { resolvePublicBuild } from './public-site-target.mjs';
// Keep internal notes only in deliberate offline apex/review builds. A Pages
// preview is publicly reachable by default, even when its canonical host is apex.
export const includeInternalResearch = () => resolvePublicBuild(process.env).includeResearch;
