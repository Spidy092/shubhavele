import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';

// All three files must come from the same compiled release. Preserve historical fixture checks.
export async function matchesPreviewRelease(dist,hash){
 const files=['studio.js','customer-planning.js','index.html'];
 const actual=await Promise.all(files.map(async file=>hash(await readFile(resolve(dist,'app',file)))));
 if(!['c2503e35a2f66c10aa349a91a4a6121c4000f851','f401ccdcf033069aa6466dd59dd094f52470969a'].includes(actual[0]))return false;
 assert.deepEqual(actual.slice(1),['3baaa27f539a28ec8cc764449446572784042dbc','9cf0a4674cb6ba0ad78040c043eae8a6500ed461']);
 return true;
}
