import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../src/templates/panna/Invitation.astro',import.meta.url),'utf8');
const start=source.indexOf('    if (audio && music) {');
const end=source.indexOf('    const share =',start);
const block=source.slice(start,end);
test('manual control reflects existing media state rather than stale button labels',()=>{
 assert.match(source,/<button class="panna-plain-link" type="button" data-panna-music hidden aria-pressed="false">Play music<\/button>/);
 assert.match(block,/const syncMusic = \(\) => \{[\s\S]*?music\.setAttribute\('aria-pressed', String\(!audio\.paused\)\);[\s\S]*?music\.textContent = audio\.paused \? 'Play music' : 'Pause music';/);
 assert.match(block,/syncMusic\(\);\s*music\.hidden = false;/);
 for(const event of ['play','pause','ended']) assert.ok(block.includes("audio.addEventListener('"+event+"', syncMusic);"));
});
test('existing manual action and volume are unchanged, and rejection only re-syncs labels',()=>{
 assert.match(block,/music\.addEventListener\('click', async \(\) => \{\s*if \(audio\.paused\) \{\s*audio\.volume = \.35;\s*try \{ await audio\.play\(\); \} catch \{ syncMusic\(\); return; \}\s*\} else audio\.pause\(\);\s*syncMusic\(\);/);
 assert.equal((block.match(/audio\.play\(\)/g)||[]).length,1);
 assert.equal((block.match(/audio\.pause\(\)/g)||[]).length,1);
 assert.equal((block.match(/audio\.volume = \.35/g)||[]).length,1);
});
