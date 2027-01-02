import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Static visible guidance and label relationships only. Never load the setup
// script, perform account access, generate a secret, or exercise verification.
const source=readFileSync(new URL('../src/pages/app/operator-mfa/index.astro',import.meta.url),'utf8');
function block(tag,id){
 const start=source.indexOf('<'+tag+' id="'+id+'"');assert.ok(start>=0,id);
 const end=source.indexOf('</'+tag+'>',start);assert.ok(end>start,id);
 return source.slice(start,end+tag.length+3);
}
const enroll=block('form','operator-enroll'),qr=block('section','operator-qr'),confirm=block('form','operator-confirm');
function once(text,needle){assert.equal(text.split(needle).length-1,1,needle)}
test('existing QR and manual setup guidance explains any compatible authenticator and both ordinary paths',()=>{
 once(qr,'Use any authenticator app that supports time-based six-digit codes (TOTP).');
 once(qr,'In the app, add an account and scan this QR code.');
 once(qr,'If you cannot scan, use the manual setup secret below.');
 once(qr,'Keep the QR code and setup secret private and off shared screens.');
 once(qr,'<canvas id="operator-qr-canvas" role="img" aria-label="Private authenticator setup QR code"></canvas>');
 once(qr,'<output id="operator-manual-key" aria-label="Authenticator setup secret"></output>');
});
test('one-time privately issued enrollment key is distinguished from authenticator setup and six-digit code',()=>{
 once(enroll,'<p id="operator-enrollment-help">Use the one-time setup key provided privately by an authorized operator and your account password. This key starts enrollment; it is not the authenticator setup secret or the six-digit code. Do not share it or your password in chat.</p>');
 once(enroll,'aria-describedby="operator-enrollment-help"');
 once(source,'id="operator-enrollment-help"');
 assert.match(enroll,/<input type="password" name="enrollmentKey"[^>]*aria-describedby="operator-enrollment-help"/);
});
test('six-digit verification field has its own unique visible contextual help, not the setup secret',()=>{
 once(confirm,'<p id="operator-code-help">After adding Shubhavele to your authenticator, enter the current six-digit code from the app. Do not enter the setup secret here.</p>');
 once(confirm,'aria-describedby="operator-code-help"');
 once(source,'id="operator-code-help"');
 assert.match(confirm,/<input type="text" name="code"[^>]*aria-describedby="operator-code-help"/);
});
test('existing two forms, three labeled fields and requirement copy remain, without new controls or availability claims',()=>{
 assert.deepEqual([...source.matchAll(/<form\b[^>]*>/g)].map(m=>m[0]),[
  '<form id="operator-enroll" method="post" hidden autocomplete="off">',
  '<form id="operator-confirm" method="post" hidden autocomplete="off">'
 ]);
 const labels=[...source.matchAll(/<label>[^<]*<input[^>]*\/><\/label>/g)].map(m=>m[0].replace(/ aria-describedby="(?:operator-enrollment-help|operator-code-help)"/g,''));
 assert.deepEqual(labels,[
  '<label>One-time setup key <input type="password" name="enrollmentKey" required minlength="32" maxlength="128" autocomplete="off" /></label>',
  '<label>Account password <input type="password" name="password" required maxlength="128" autocomplete="current-password" /></label>',
  '<label>Six-digit authenticator code <input type="text" name="code" required inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" /></label>'
 ]);
 assert.equal([...source.matchAll(/<input\b/g)].length,3);
 assert.deepEqual([...source.matchAll(/<button\b[^>]*>([^<]+)<\/button>/g)].map(m=>m[1]),[
  'Start authenticator setup','Confirm authenticator','Hide setup details','Sign out and verify again','Check setup again','Try again'
 ]);
 assert.ok(qr.startsWith('<section id="operator-qr" hidden aria-labelledby="operator-qr-heading">'));
 assert.match(source,/fresh password and authenticator check (?:to verify|for) each admin session\. Permissions are checked separately\./);
 once(source,'<p>Each permission is still checked separately on the server.</p>');
 once(source,'A lost setup secret requires a new privately issued key; this screen cannot bypass verification.');
});
