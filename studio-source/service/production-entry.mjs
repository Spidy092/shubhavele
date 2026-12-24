import { createStudioEntry } from "./test-deploy/entry.mjs";

const productionOrigin = "https://shubhavele.life";

export default createStudioEntry(
  (url, env) => env.STUDIO_ENV === "production" && url.origin === productionOrigin,
);
