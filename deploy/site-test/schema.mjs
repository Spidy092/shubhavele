// Only empty, dedicated site-test databases. No changes to the application DB.
import fs from 'node:fs';
const read=file=>fs.readFileSync(new URL('../../workers/application/'+file,import.meta.url),'utf8');
const sql=read('optional-migrations/razorpay-test/0001.sql').split(/^-- @statement\s*$/m)
 .map(x=>x.replace(/^\s*--.*$/gm,'').trim()).filter(x=>/^CREATE (?:UNIQUE )?(?:TABLE (?:payment_orders|payment_captures|entitlements)|TRIGGER|INDEX)/.test(x));
console.log(read('migrations/0002_invitations.sql').split('CREATE TABLE media')[0],sql.join('\n'));
console.log(fs.readFileSync(new URL('./responses.sql',import.meta.url),'utf8'));
console.log(fs.readFileSync(new URL('./rsvp-options.sql',import.meta.url),'utf8'));
