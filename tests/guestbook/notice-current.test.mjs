import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { guestbook } from "../../workers/application/guestbook/service.mjs";

test("a displayed guestbook notice is specific to publication, policy and text", async t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE invitations(id TEXT PRIMARY KEY,owner_id TEXT,public_id TEXT);
    CREATE TABLE publication_live(invitation_id,public_id,generation,revision_id,kind,expires_at);
    INSERT INTO invitations VALUES('site','fictional-owner','card');
    INSERT INTO publication_live VALUES('site','card',1,'r1','live',NULL);
  `);
  db.exec(readFileSync(new URL("../../workers/application/optional-migrations/guestbook/0001.sql",import.meta.url),"utf8"));
  db.exec("INSERT INTO gb_books(site,owner,generation,revision,policy,enabled,version,created,updated) VALUES('site','fictional-owner',1,'r1','p1',1,1,1,1)");
  const adapter = {
    prepare: sql => ({bind: (...args) => ({
      first: () => db.prepare(sql).get(...args),
      all: () => ({results:db.prepare(sql).all(...args)}),
      run: () => ({meta:db.prepare(sql).run(...args)})
    })}),
    batch: list => list.map(q=>q.all())
  };
  let admits=0;
  const p={origin:"https://localhost",mode:"local-rehearsal",ref:"p1",consent:"Example",
    max:120,page:5,bytes:2048,ttl:10000,identity:()=>null,direct:()=>false,
    delivery:()=>true,ready:()=>true,admit:()=>{admits++;return true;}};
  const call = body => guestbook(new Request(p.origin+"/i/card/guestbook",body ? {
    method:"POST",headers:{origin:p.origin,"content-type":"application/json"},body:JSON.stringify(body)
  }:{}),adapter,{view:"guest",id:"card"},p);
  const get=async()=> (await call()).json();
  const before=await get();
  assert.match(before.noticeRef,/^[a-f0-9]{64}$/);
  const post={version:1,key:crypto.randomUUID(),consent:true,body:"Fictional wish"};
  assert.equal((await call(post)).status,409);
  for (const change of [
    ()=>{p.consent="Different";},
    ()=>{db.exec("UPDATE gb_books SET policy='p2'");p.ref="p2";},
    ()=>db.exec("UPDATE publication_live SET generation=2; UPDATE gb_books SET generation=2"),
    ()=>db.exec("UPDATE publication_live SET revision_id='r2'; UPDATE gb_books SET revision='r2'")
  ]){
    const stale=await get();
    change();
    assert.equal((await call({...post,noticeRef:stale.noticeRef})).status,409);
  }
  assert.equal(admits,0);
  assert.equal(db.prepare("select count(*) n from gb_messages").get().n,0);
  const current=await get();
  assert.equal(current.version,1);
  assert.equal((await call({...post,noticeRef:current.noticeRef})).status,202);
  assert.equal(db.prepare("select count(*) n from gb_messages where state='pending'").get().n,1);
});
