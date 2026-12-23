// Read-only private copy of the existing application schema. IDs are data, not paths.
// No Cloudflare credential or billable service required.
import { DatabaseSync } from 'node:sqlite';
const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
export function openOwnerMediaSource({applicationDb, readPrivateObject}) {
  if(typeof readPrivateObject!=='function') throw new TypeError('missing private object adapter');
  const db=new DatabaseSync(applicationDb,{readOnly:true});
  const query=db.prepare(`SELECT m.id AS asset, i.id AS invitation, i.owner_id AS owner,
    m.storage_key AS storageKey, m.mime, m.bytes AS size, m.sha256 AS hash
    FROM media m JOIN invitations i ON i.id=m.invitation_id
    WHERE i.owner_id=? AND i.id=? AND m.id=?`);
  function current(s) {
    const r=query.get(s.owner,s.invitation,s.asset);
    if(!r || !Object.hasOwn(extension,r.mime) ||
       r.storageKey!=='owned/'+r.invitation+'/'+r.asset+'.'+extension[r.mime]) return null;
    // storeMedia inserts immutable, uniquely keyed bytes. It never replaces an uploaded ID.
    return {...r,revision:1};
  }
  return {
    lookup(s) {
      const r=current(s);if(!r)return null;
      const {storageKey,...receipt}=r;return receipt;
    },
    readSource(s, size, cap) {
      const r=current(s);
      if(!r || s.revision!==r.revision || r.size!==size || size>cap) throw new Error('private object unavailable');
      return readPrivateObject(r.storageKey, size, cap);
    },
    close(){ db.close(); }
  };
}
