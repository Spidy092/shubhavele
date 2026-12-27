import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readAuthEmail } from "../../workers/application/auth-email.mjs";
import { migration } from "./harness.mjs";
test("verified application session, real claim, synthetic live R2 and withdrawal", async () => {
  const origin = "https://localhost:8788";
  const bindings = {
    APP_ORIGIN: origin,
    APP_ENV: "development",
    AUTH_LOCAL_DEV: "true",
    AUTH_EMAIL_MODE: "capture",
    BETTER_AUTH_SECRET: "local-journey-synthetic-secret-more-than-thirty-two",
    AUTH_EMAIL_OUTBOX_KEY: "local-journey-outbox-secret-more-than-thirty-two",
    CASHFREE_CLIENT_ID: "fixture-provider",
    CASHFREE_CLIENT_SECRET: "fixture-provider-secret",
    CASHFREE_MODE: "sandbox",
    PAYMENT_PRICE_PAISA: "12345",
    MAX_UPLOAD_BYTES: "1048576",
    MAX_IMAGE_DIMENSION: "2048",
    MAX_IMAGES_PER_INVITATION: "8",
    PUBLIC_ASSET_ORIGIN: "https://assets.example.test",
    SHARED_PREVIEW_POLICY: JSON.stringify({
      scope: "preview",
      recipientVerification: "verified-email",
      ownerCounts: false,
      pendingReserves: true,
      replacements: false,
      clock: "issuance",
      replenish: false,
    }),
  };
  const code = `
import app from './workers/application/index.mjs';

import {getIdentity} from './workers/application/auth.mjs';
import {routeGuestbook, deliveryGate} from './workers/application/guestbook/routes.mjs';
export default {fetch(r,env,ctx){
 const path=new URL(r.url).pathname;
 const id=path.split('/')[2];
 const policy={
   mode:'local-rehearsal',origin:env.APP_ORIGIN,ref:'fiction',consent:'Fixture only',
   max:180,page:2,bytes:2048,ttl:3600000,ready:()=>true,admit:()=>true,
   identity:req=>getIdentity(req,env),
   // Only the single synthetic direct claim exists in this isolated DB.
   direct:()=>true,
   delivery:deliveryGate(id,async publicId=>{
     const meta=(await env.PUBLISHED_HTML.head('live/'+publicId+'/index.html'))?.customMetadata;
     if(!meta)return null;
     return {...meta,generation:Number(meta.generation),revision:meta.revisionId,
       expiresAt:meta.expiresAt==null?null:Number(meta.expiresAt),access:'public'};
   })
 };
 return routeGuestbook(r,env.DB,path.startsWith('/api/')?'owner':'guest',policy) ?? app.fetch(r,env,ctx);
}};
`;
  const compiled = await build({
    stdin: { contents: code, resolveDir: process.cwd() },
    bundle: true,
    write: false,
    platform: "browser",
    format: "esm",
    conditions: ["workerd", "worker", "module"],
    external: ["node:*", "cloudflare:*"],
  });
  const outgoing = [],
    outboundService = "journey-no-egress";
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      cf: false,
      workers: [
        {
          name: "journey-app",
          compatibilityDate: "2026-12-01",
          compatibilityFlags: ["nodejs_compat"],
          modules: [
            {
              type: "ESModule",
              path: "app.mjs",
              contents: compiled.outputFiles[0].text,
            },
          ],
          bindings,
          outboundService,
          d1Databases: { DB: "journey-db" },
          r2Buckets: {
            DRAFTS: "journey-drafts",
            PUBLISHED_HTML: "journey-live",
            PUBLIC_ASSETS: "journey-assets",
          },
        },
        {
          name: "journey-delivery",
          compatibilityDate: "2026-12-01",
          modules: [
            {
              type: "ESModule",
              path: "guest.mjs",
              contents: await fs.readFile("workers/delivery/index.mjs", "utf8"),
            },
          ],
          r2Buckets: { PUBLISHED_HTML: "journey-live" },
          outboundService,
        },
        {
          name: outboundService,
          compatibilityDate: "2026-12-01",
          modules: true,
          script:
            "export default {fetch(request,env){return env.DENY.fetch(request)}}",
          serviceBindings: {
            DENY(request) {
              outgoing.push(new URL(request.url).hostname);
              return new Response(null, { status: 502 });
            },
          },
        },
      ],
    }),
  );
  try {
    const db = await mf.getD1Database("DB", "journey-app");
    for (const path of (
      await fs.readdir("workers/application/migrations")
    ).sort()) {
      const sql = (
        await fs.readFile("workers/application/migrations/" + path, "utf8")
      ).replace(/^\s*--.*$/gm, "");
      await db.batch(
        sql
          .split(";")
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => db.prepare(x)),
      );
    }

    for (const sql of migration.trim().split(/;\s*(?=CREATE )/))
      await db.prepare(sql).run();
    const worker = await mf.getWorker("journey-app"),
      guest = await mf.getWorker("journey-delivery");
    let cookie = "";
    const request = (
      path,
      data,
      method = data === undefined ? "GET" : "POST",
    ) =>
      worker.fetch(origin + path, {
        method,
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(data === undefined
            ? {}
            : { Origin: origin, "Content-Type": "application/json" }),
        },
        body: data === undefined ? undefined : JSON.stringify(data),
        redirect: "manual",
      });
    const email = "integrated-fixture@example.test",
      password = "Fictional long passphrase 418";
    assert.equal(
      (
        await request("/api/auth/sign-up/email", {
          name: "Journey fixture",
          email,
          password,
        })
      ).status,
      200,
    );
    const outbox = await db
      .prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'")
      .first();
    const verified = await readAuthEmail(bindings, outbox);
    const verify = await worker.fetch(verified.url, { redirect: "manual" });
    assert.ok(
      [200, 302, 303].includes(verify.status),
      await verify.clone().text(),
    );
    const logged = await request("/api/auth/sign-in/email", {
      email,
      password,
    });
    assert.equal(logged.status, 200, await logged.clone().text());
    cookie = logged.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const identity = (await (await request("/api/auth/get-session")).json())
      .user;
    assert.equal(identity.emailVerified, true);
    const claimInput = {
      templateId: "naadu",
      localDraftId: "9ccc4a33-1285-46d7-b5d6-cc1ccc501234",
      expectedOwnerId: identity.id,
      draft: {
        templateId: "naadu",
        title: "Naadu private draft fixture",
        celebrants: "ಮೀರಾ ಮತ್ತು ಕಿರಣ್",
        sections: [
          {
            id: "secret-rehearsal",
            type: "text",
            enabled: false,
            title: "Private rehearsal fixture",
            text: "Not for guests",
          },
          {
            id: "note-retained",
            type: "text",
            title: "Retained directions fixture",
            text: "The east entrance",
          },
        ],
        ceremonies: [
          {
            id: "greeting",
            enabled: true,
            title: "Fictional Mehendi",
            date: "2028-02-14",
            time: "17:30",
            timeZone: "Asia/Kolkata",
            venue: "Fictional hall",
          },
          {
            id: "private-gathering",
            enabled: false,
            title: "Private ceremony fixture",
          },
        ],
      },
    };
    const created = await request("/api/invitations/claim-local", claimInput);
    assert.equal(created.status, 201, await created.clone().text());
    let draft = await created.json();
    const route = "/api/invitations/" + draft.id;

    const { public_id: id } = await db
      .prepare("SELECT public_id FROM invitations WHERE id=?")
      .bind(draft.id)
      .first();
    const bucket = await mf.getR2Bucket("PUBLISHED_HTML", "journey-app");
    const key = "live/" + id + "/index.html";
    const metadata = {
      publicId: id,
      kind: "live",
      generation: "1",
      revisionId: "fiction",
    };
    await bucket.put(key, "<!doctype html><h1>Fictional event</h1>", {
      customMetadata: metadata,
    });
    await db
      .prepare(
        "INSERT INTO publication_live VALUES(?,?,1,'fiction','live',NULL,1)",
      )
      .bind(draft.id, id)
      .run();
    assert.equal((await guest.fetch(origin + "/i/" + id + "/")).status, 200);
    const owner = route + "/guestbook",
      card = "/i/" + id + "/guestbook";
    async function book(path, body, session = cookie) {
      const res = await worker.fetch(origin + path, {
        method: body ? "POST" : "GET",
        headers: {
          origin,
          "content-type": "application/json",
          ...(path.startsWith("/api/")
            ? {
                "x-invitation-context": encodeURIComponent(identity.id),
                cookie: session,
              }
            : {}),
        },
        body: body && JSON.stringify({ ...body, key: crypto.randomUUID() }),
      });
      return { status: res.status, ...(await res.json()) };
    }
    assert.equal((await book(owner, undefined, "")).status, 403);
    assert.equal(
      (await book(owner, { enabled: true, generation: 1, version: 0 })).status,
      200,
    );
    const body = "  ಶುಭಾಶಯಗಳು\nबधाई हो!   ";
    assert.equal(
      (await book(card, { body, consent: true, version: 1, noticeRef: (await book(card)).noticeRef })).status,
      202,
    );
    assert.deepEqual((await book(card)).items, []);
    const [msg] = (await book(owner)).items;
    assert.equal(msg.body, body);
    const action = { id: msg.id, expected: 1, version: 1, state: "approved" };
    assert.equal((await book(owner, action)).status, 200);
    assert.deepEqual((await book(card)).items, [{ body }]);
    assert.equal(
      (await book(owner, { ...action, expected: 2, state: "deleted" })).status,
      200,
    );
    assert.deepEqual((await book(card)).items, []);
    assert.equal((await book(owner + "?state=history")).items[0].body, null);
    await bucket.put(key, "next", {
      customMetadata: { ...metadata, generation: "2" },
    });
    assert.equal((await book(card)).status, 404);
    await bucket.delete(key);
    assert.equal((await book(card)).status, 404);
    await db.prepare("DELETE FROM session").run();
    assert.equal((await book(owner)).status, 403);
    assert.deepEqual(outgoing, []);
  } finally {
    await mf.dispose();
  }
});
