import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const copy="Temporary edits on this page only: names or event title, date and time, venue and invitation message. The sample programme entries, story, family details and images remain examples. Updating the preview does not save or publish an invitation.";
const cases=[
  {
    "d": "blush-minimal",
    "p": "bm",
    "fields": [
      "title",
      "date",
      "venue",
      "description"
    ],
    "events": 2
  },
  {
    "d": "chandni-mahal-3d",
    "p": "cm",
    "fields": [
      "title",
      "date",
      "venue",
      "description"
    ],
    "events": 3
  },
  {
    "d": "classic-ivory",
    "p": "ci",
    "fields": [
      "title",
      "date",
      "venue",
      "description"
    ],
    "events": 2
  },
  {
    "d": "rajdwar",
    "p": "rj",
    "fields": [
      "title",
      "date",
      "venue",
      "description"
    ],
    "events": 3
  },
  {
    "d": "kalyanam",
    "p": "ky",
    "fields": [
      "title",
      "date",
      "venue",
      "description"
    ],
    "events": 4
  },
  {
    "d": "royal-nikah-emerald",
    "p": "rne",
    "fields": [
      "title",
      "date",
      "venue",
      "description"
    ],
    "events": 3
  }
];
for(const {d,p,fields,events} of cases) test(d+' describes the limits of its four-field temporary sample',()=>{
 const base='../src/templates/'+d+'/';
 const source=readFileSync(new URL(base+'Invitation.astro',import.meta.url),'utf8');
 const descriptor=JSON.parse(readFileSync(new URL(base+'demo.json',import.meta.url),'utf8'));
 const styles=readFileSync(new URL(base+'styles.css',import.meta.url),'utf8');
 const note=source.match(new RegExp('<p class="'+p+'-edit-note">([\\s\\S]*?)</p>'));
 const form=source.match(new RegExp('<form class="'+p+'-form" data-edit[^>]*>[\\s\\S]*?</form>'))?.[0];
 assert.ok(note);
 assert.equal(note[1].trim(),copy);
 assert.ok(form);
 assert.ok(source.indexOf(note[0])<source.indexOf(form));
 assert.deepEqual([...form.matchAll(/<(?:input|textarea)\b[^>]*\bname="([^"]+)"/g)].map(m=>m[1]),fields);
 assert.ok(form.includes('Update preview'));
 assert.ok(form.includes('Restore demo values'));
 assert.ok(form.includes('role="status"'));
 assert.ok(source.includes('eventsList = template.events ?? []'));
 assert.match(source,/eventsList\.map\(\(ev(?:,\s*index)?\)/);
 assert.ok(source.includes('story.body') && source.includes('story.art.alt'));
 assert.ok(source.includes('families.groom') && source.includes('families.bride'));
 assert.equal(descriptor.events.length,events);
 assert.ok(descriptor.story.body && descriptor.story.art && descriptor.families.groom && descriptor.families.bride);
 assert.match(styles,new RegExp('\\.'+p+'-edit-note\\s*\\{'));
});
const guidance='Try fictional details. To update this sample, enter both cover names and each celebration’s date, time and venue; dress code is optional. Only this tab changes. Nothing is saved, uploaded or published. The original story, family names and art remain examples.';
for(const [id,p] of [['deepotsav','deep'],['ivory-editorial','iv']]) test(id+' documents its existing temporary sample requirements',()=>{
  const base='../src/templates/'+id+'/';
  const source=readFileSync(new URL(base+'Invitation.astro',import.meta.url),'utf8');
  const logic=readFileSync(new URL(base+'personalization.ts',import.meta.url),'utf8');
  const dialog=source.match(new RegExp('<dialog[^>]*data-'+p+'-dialog[^>]*>[\\s\\S]*?</dialog>'))?.[0];
  assert.ok(dialog);
  assert.ok(dialog.includes('aria-describedby="'+p+'-editor-guidance"'));
  assert.ok(dialog.includes('<p id="'+p+'-editor-guidance">'+guidance+'</p>'));
  assert.equal(source.match(new RegExp('id="'+p+'-editor-guidance"','g'))?.length,1);
  assert.match(dialog,/<input required maxlength="80" name="first"/);
  assert.match(dialog,/<input required maxlength="80" name="second"/);
  assert.match(dialog,/type="date" required name=\{\`date-\$\{index\}\`\}/);
  assert.match(dialog,/type="time" required name=\{\`time-\$\{index\}\`\}/);
  assert.match(dialog,/<label>Venue<input required maxlength="160" name=\{\`venue-\$\{index\}\`\}/);
  assert.match(dialog,/<label>Dress code<input maxlength="100" name=\{\`dress-\$\{index\}\`\}/);
  assert.match(logic,/normalize\(field\('first'\), 80, true\)/);
  assert.match(logic,/normalize\(field\('second'\), 80, true\)/);
  assert.match(logic,/normalize\(field\(\`venue-\$\{index\}\`\), 160, true\)/);
  assert.match(logic,/normalize\(field\(\`dress-\$\{index\}\`\), 100, false\)/);
  assert.match(logic,/return instant &&/);
});
