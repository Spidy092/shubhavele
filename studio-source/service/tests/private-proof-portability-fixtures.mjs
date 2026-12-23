import {createHash} from 'node:crypto';
export const hash = input => createHash('sha256').update(Buffer.from(input)).digest('hex');
export const origin = 'https://studio-proof-portability.fixture.invalid';
export const primary = 'primary', mirror = 'mirror';
export const accountA = 'fixture-owner-a', accountB = 'fixture-owner-b';
export const grants = Object.fromEntries(['a','b','expired'].map((k,i) => [k, 'ps1_'+String(i+1).repeat(64)]));
export const scope = (k,id) => '/api/studios/studio-'+k+'/galleries/gallery-'+k+'/'+id;
export const recipient = id => '/api/review/proofs/'+id;
export const proofType = 'image/png';
export const cache = 'private, no-store';
export const fixtureObjects = new Map([
  ['proofs/fixture-a',Buffer.from('fixture bytes for studio A')],
  ['proofs/fixture-b',Buffer.from('fixture bytes for studio B')],
  ['proofs/fixture-b2',Buffer.from('fixture bytes visible in studio B only')],
]);

// Only the columns required by the existing read/revoke queries. This test does
// not apply a project migration, export a private database or test schema conversion.
const fixtureTables = [
  'CREATE TABLE photo_studios(id TEXT PRIMARY KEY)',
  'CREATE TABLE photo_studio_memberships(studio_id TEXT,subject TEXT,active INTEGER,PRIMARY KEY(studio_id,subject))',
  'CREATE TABLE photo_galleries(id TEXT PRIMARY KEY,studio_id TEXT,name TEXT,project_id TEXT,created_at TEXT)',
  'CREATE TABLE photo_gallery_revisions(studio_id TEXT,gallery_id TEXT,version INT,items_json TEXT,PRIMARY KEY(studio_id,gallery_id,version))',
  'CREATE TABLE photo_review_grants(id TEXT PRIMARY KEY,token_digest TEXT UNIQUE,studio_id TEXT,gallery_id TEXT,version INT,role TEXT,created_by TEXT,expires_at INT,revoked INT)',
  'CREATE TABLE photo_proofs(studio_id TEXT,gallery_id TEXT,asset_id TEXT,storage_key TEXT UNIQUE,byte_size INT,PRIMARY KEY(studio_id,gallery_id,asset_id))',
];

export async function seedFixture(db) {
  await db.batch(fixtureTables.map(q=>db.prepare(q)));
  const q=(sql,...args)=>db.prepare(sql).bind(...args);
  await db.batch([
    q('INSERT INTO photo_studios VALUES (?),(?)','studio-a','studio-b'),
    q('INSERT INTO photo_studio_memberships VALUES (?,?,1),(?,?,1)','studio-a',accountA,'studio-b',accountB),
    q('INSERT INTO photo_galleries VALUES (?,?,?,?,?),(?,?,?,?,?)',
      'gallery-a','studio-a','Gallery A','project-a','fixture',
      'gallery-b','studio-b','Gallery B','project-b','fixture'),
    ...['a','b'].map(id=>q('INSERT INTO photo_gallery_revisions VALUES (?,?,1,?)',
      'studio-'+id,'gallery-'+id,JSON.stringify((id==='a'?['same-id']:['same-id','only-b']).map(assetId=>({assetId}))))),
    ...[['a',accountA,'a',3600],['b',accountB,'b',3600],['a',accountA,'expired',-1]]
     .map(([st,actor,j,ttl])=>q('INSERT INTO photo_review_grants VALUES (?,?,?,?,1,\'family\',?,unixepoch()+?,0)',
        'grant-'+j,hash(grants[j]),'studio-'+st,'gallery-'+st,actor,ttl)),
    ...[['a','same-id','fixture-a'],['b','same-id','fixture-b'],['b','only-b','fixture-b2']]
     .map(([st,asset,id])=>q('INSERT INTO photo_proofs VALUES (?,?,?,?,?)',
       'studio-'+st,'gallery-'+st,asset,'proofs/'+id,fixtureObjects.get('proofs/'+id).length))
  ]);
}
