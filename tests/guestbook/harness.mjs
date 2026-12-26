import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
export const read = (path) =>
  readFileSync(new URL("../../" + path, import.meta.url), "utf8");
export const migration = read(
  "workers/application/optional-migrations/guestbook/0001.sql",
);
export const seed = [
  ...["0002_invitations", "0004_publication"].map(
    (file, i) =>
      read("workers/application/migrations/" + file + ".sql").match(
        new RegExp(
          "CREATE TABLE " +
            (i ? "publication_live" : "invitations") +
            " [^;]+;",
        ),
      )[0],
  ),
  ...["a", "b"].flatMap((x) => [
    `INSERT INTO invitations VALUES ('${x}','user-${x}','card-${x}','test','{}',1,1,1);`,
    `INSERT INTO publication_live VALUES ('${x}','card-${x}',1,'r1','live',NULL,1);`,
  ]),
];
const entry = `
import {routeGuestbook} from './routes.mjs'
export default {fetch(r,{DB}){
 const url=new URL(r.url), view=url.pathname.startsWith('/api/')?'owner':'guest'
 const cookie=r.headers.get('cookie')
 return routeGuestbook(r,DB,view,{
 origin:url.origin,mode:'local-rehearsal',max:180,page:2,bytes:2048,ttl:3600000,ref:'DEMO-01',consent:'Test only · I agree to share this fictional message after review.',
 ready:()=>cookie!=='restore',admit:()=>cookie!=='limited',delivery:()=>cookie==='pass=yes'||cookie==='limited',
 direct:()=>cookie!=='studio',identity:()=>({emailVerified:cookie!=='unverified',id:cookie==='b'||cookie==='pass=b'?'user-b':'user-a'})
 }) ?? new Response(null,{status:404})
}}
`;
export async function fixture(t) {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: "gb",
          compatibilityDate: "2026-12-10",
          modules: ["entry", "routes", "service", "privacy"].map((name) => ({
            type: "ESModule",
            path: name + ".mjs",
            contents:
              name === "entry"
                ? entry
                : read("workers/application/guestbook/" + name + ".mjs"),
          })),
          d1Databases: ["DB", "ACCESS", "ARCHIVE"],
        },
      ],
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB", "gb");
  for (const sql of [...seed, ...migration.trim().split(/;\s*(?=CREATE )/)])
    await db.prepare(sql.endsWith(";") ? sql : sql + ";").run();
  const origin = (await mf.ready).origin;
  const call = async (path, body, cookie = "pass=yes", headers = {}) => {
    const res = await mf.dispatchFetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: {
        origin,
        cookie,
        "x-invitation-context": "user-a",
        "content-type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, ...(await res.json()) };
  };
  const archive = await mf.getD1Database("ARCHIVE", "gb");
  await archive
    .prepare(
      read("workers/application/optional-migrations/guestbook/checkpoint.sql"),
    )
    .run();
  return {
    call,
    db,
    archive,
    origin,
    access: await mf.getD1Database("ACCESS", "gb"),
  };
}
