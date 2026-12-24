// Deployable candidate for an isolated, operator-approved TEST origin only.
import { createPhotoStudioWorker } from "../worker.mjs";
import { signInPage } from "../sign-in.mjs";
import { directoryPilot } from "../directory-pilot.mjs";
import { costingPilot } from "../costing-pilot.mjs";
import { guestPilot } from "../guest-pilot.mjs";
import { hostedAlbumPilot, hostedAlbumEnvironment, hostedAlbumReady, hostedAlbumEditorReady } from "../optional/hosted-album/adapter.mjs";
import { sessionFromBinding } from "../worker.mjs";
import { handleHostedAlbumLayout, hostedAlbumLayoutReady } from "../optional/hosted-album-layout/entry.mjs";

const studio = createPhotoStudioWorker({
  signInPage,
  directoryPilot,
  costingPilot,
  guestPilot,
  albumPilot: hostedAlbumPilot,
});
const headers = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};
export function createStudioEntry(acceptsOrigin) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.protocol !== "https:" || url.origin !== env.AUTH_ORIGIN || !acceptsOrigin(url, env))
        return new Response(null, { status: 404, headers });
      if (request.method === "GET" && url.pathname === "/desk/health") {
        try {
          if (!env.IDENTITY?.fetch || !env.PROOFS?.head || !env.DB)
            throw Error("Missing binding");
          const schema = await env.DB.prepare(
            "SELECT name FROM sqlite_schema WHERE type IN ('table','view')",
          ).all();
          const names = new Set(schema.results.map((row) => row.name));
          const checks = [
            [
              "required",
              [
                "photo_studios",
                "photo_owner_activations",
                "photo_team_operators",
                "photo_proofs",
              ],
            ],
            ["STUDIO_REQUESTS", ["photo_studio_requests"]],
            ["STUDIO_BOOKINGS", ["photo_booking_history"]],
            ["STUDIO_OPERATIONS", ["photo_workspace_events", "photo_paused"]],
            ["STUDIO_DIRECTORY", ["photo_directory_cards"]],
            ["STUDIO_GUEST_PILOT", ["photo_open_events", "photo_guest_visible"]],
            [
              "STUDIO_PROOF_ALLOWANCE",
              ["photo_proof_allowances", "photo_proof_reservations"],
            ],
          ];
          for (const [flag, tables] of checks) {
            if (
              (flag === "required" || env[flag] === "enabled") &&
              tables.some((table) => !names.has(table))
            )
              throw Error("Schema unavailable");
          }
          if (env.STUDIO_REVIEW_NOTES === "enabled") {
            const columns = await env.DB.prepare(
              "PRAGMA table_info(photo_review_grants)",
            ).all();
            if (!columns.results.some((row) => row.name === "notes_json"))
              throw Error("Notes schema unavailable");
          }
          if (env.STUDIO_ENV === "production") {
            if (names.has("photo_studio_shared_storage") && env.STUDIO_SHARED_ALBUM_QUOTA !== "enabled")
              throw Error("Shared album accounting must remain enabled");
            if (env.STUDIO_ALBUM_EDITOR === "enabled" && !await hostedAlbumEditorReady(env))
              throw Error("Album editor assets unavailable");
            if (env.STUDIO_HOSTED_ALBUM_LAYOUT === "enabled" && !await hostedAlbumLayoutReady(env)) throw Error("Hosted layout unavailable");
            if (env.STUDIO_ALBUM_PILOT === "enabled") {
              if (!await hostedAlbumReady(env)) throw Error("Album review unavailable");
              await env.ALBUM_FILES.head("__diagnostic__/never-written");
            }
          }
          await env.PROOFS.head("__diagnostic__/never-written");
          const auth = await env.IDENTITY.fetch(
            new Request(url.origin + "/api/auth/capabilities", {
              redirect: "manual",
            }),
          );
          if (!auth.ok) throw Error("Identity unavailable");
          const config = await auth.json();
          if (config.password !== true && config.google !== true)
            throw Error("Sign-in unavailable");
          return Response.json({ status: "ready" }, { headers });
        } catch {
          return Response.json(
            { status: "unavailable" },
            { status: 503, headers },
          );
        }
      }
      if (request.method === "GET" && url.pathname === "/desk/album-capabilities") {
        try {
          const actor=await sessionFromBinding(request,env);
          if (!actor || !await env.DB.prepare("SELECT 1 FROM photo_studio_memberships WHERE subject=? AND active=1").bind(actor.subject).first())
            return Response.json({albumEditor:false,albumReview:false},{status:403,headers});
          const editor=env.STUDIO_ENV==="production" ? await hostedAlbumEditorReady(env) : !!env.ALBUM_UI?.fetch;
          const ready=editor&&(env.STUDIO_ENV==="production" ? await hostedAlbumReady(env) : env.STUDIO_ALBUM_PILOT==="enabled" && !!env.ALBUM_FILES);
          return Response.json({albumEditor:editor,albumReview:ready,...(env.STUDIO_HOSTED_ALBUM_LAYOUT==="enabled"?{albumLayout:editor&&await hostedAlbumLayoutReady(env)}:{})},{headers});
        } catch { return Response.json({albumEditor:false,albumReview:false},{status:503,headers}); }
      }
      const effective=await hostedAlbumEnvironment(env);
      const layout=await handleHostedAlbumLayout(request,effective);
      if(layout)return layout;
      const response = await studio.fetch(request, effective);
      const protectedResponse = new Response(response.body, response);
      protectedResponse.headers.set("x-robots-tag", "noindex, nofollow");
      return protectedResponse;
    },
  };
}

export default createStudioEntry(
  (url, env) => env.STUDIO_ENV === "isolated-test" && url.origin === env.STUDIO_TEST_ORIGIN,
);
