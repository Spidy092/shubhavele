// Pure, provider-free release intent normalization. This is NOT authorization.
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const VERSION = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const surfaces = Object.freeze({ pages: "shubhavele.life", application: "shubhavele-live-application" });
const keys = ["surface","target","commit","artifactDigest","previousVersion","inventoryDigest","verificationDigest"];
export function normalizeReleasePlan(input, context) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== keys.length || keys.some(k => !Object.hasOwn(input,k)))
    throw new Error("Exact release plan schema required");
  if (context?.repository !== "Spidy092/shubhavele" || context?.ref !== "refs/heads/main" ||
      context?.event !== "workflow_dispatch" || !SHA.test(context?.sha ?? "") ||
      input.commit !== context.sha) throw new Error("Release plan must pin trusted main dispatch");
  if (typeof input.surface !== 'string' || !Object.hasOwn(surfaces,input.surface) || input.target !== surfaces[input.surface])
    throw new Error("Unrecognized or mismatched release target");
  for(const k of ["artifactDigest","inventoryDigest","verificationDigest"])
    if(typeof input[k] !== "string" || !DIGEST.test(input[k])) throw new Error("Invalid evidence digest");
  if(typeof input.previousVersion !== "string" || !VERSION.test(input.previousVersion))
    throw new Error("Exact previous deployment/version required");
  return Object.freeze(Object.fromEntries(keys.map(k => [k,input[k]])));
}
