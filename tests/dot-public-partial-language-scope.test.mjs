import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cases = [
  {
    "id": "marigold-courtyard",
    "p": "mc",
    "following": "<!-- (2) Countdown as sunburst tiles -->",
    "labels": [
      [
        "Our story",
        "ನಮ್ಮ ಕಥೆ"
      ],
      [
        "You’re invited.",
        "ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಲಾಗಿದೆ."
      ],
      [
        "Schedule",
        "ವೇಳಾಪಟ್ಟಿ"
      ],
      [
        "The Venue",
        "ಸ್ಥಳ"
      ],
      [
        "Wishes wall",
        "ಶುಭಾಶಯಗಳ ಗೋಡೆ"
      ],
      [
        "A little blessing",
        "ಒಂದು ಚಿಕ್ಕ ಆಶೀರ್ವಾದ"
      ]
    ]
  },
  {
    "id": "silk-and-kolam",
    "p": "sk",
    "following": "<div class=\"sk-hero-frame sk-rv\" data-scroll-reveal>",
    "labels": [
      [
        "At the threshold",
        "ಹೊಸ್ತಿಲಲ್ಲಿ"
      ],
      [
        "You’re invited.",
        "ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಲಾಗಿದೆ."
      ],
      [
        "Schedule",
        "ವೇಳಾಪಟ್ಟಿ"
      ],
      [
        "The Heritage Courtyard",
        "ಸಾಂಸ್ಕೃತಿಕ ಅಂಗಳ"
      ],
      [
        "Wishes wall",
        "ಶುಭಾಶಯಗಳ ಗೋಡೆ"
      ],
      [
        "A little blessing",
        "ಒಂದು ಚಿಕ್ಕ ಆಶೀರ್ವಾದ"
      ]
    ]
  },
  {
    "id": "petal-post",
    "p": "pp",
    "following": "{families && (",
    "labels": [
      [
        "Inside the envelope",
        "ಲಕೋಟೆಯ ಒಳಗೆ"
      ],
      [
        "You’re invited.",
        "ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಲಾಗಿದೆ."
      ],
      [
        "Schedule",
        "ವೇಳಾಪಟ್ಟಿ"
      ],
      [
        "The Address on the Envelope",
        "ಲಕೋಟೆಯ ಮೇಲಿನ ವಿಳಾಸ"
      ],
      [
        "Wishes wall",
        "ಶುಭಾಶಯಗಳ ಗೋಡೆ"
      ],
      [
        "A little blessing",
        "ಒಂದು ಚಿಕ್ಕ ಆಶೀರ್ವಾದ"
      ]
    ]
  }
];
for (const {id,p,following,labels} of cases) test(id+' describes partial demo language without changing existing labels',()=>{
  const base='../src/templates/'+id+'/';
  const source=readFileSync(new URL(base+'Invitation.astro',import.meta.url),'utf8');
  const descriptor=JSON.parse(readFileSync(new URL(base+'demo.json',import.meta.url),'utf8'));
  const styles=readFileSync(new URL(base+'styles.css',import.meta.url),'utf8');
  const group=source.match(new RegExp('<div class="'+p+'-lang-toggle"[^>]*>'))?.[0];
  assert.ok(group);
  assert.match(group,/aria-label="Language for selected demo labels"/);
  assert.ok(group.includes('aria-describedby="'+p+'-language-scope"'));
  assert.match(group,/role="group"/);
  assert.match(group,/data-lang-toggle/);
  const note=source.match(new RegExp('<p id="'+p+'-language-scope" class="'+p+'-hint">([^<]+)</p>'));
  assert.ok(note);
  assert.equal(note[1],'Changes selected demo headings and labels only. Other invitation text stays as shown.');
  assert.equal(source.match(new RegExp('id="'+p+'-language-scope"','g'))?.length,1);
  const barEnd=source.indexOf('</div>',source.indexOf(group));
  const outerEnd=source.indexOf('</div>',barEnd+6);
  assert.ok(outerEnd>=0 && outerEnd<source.indexOf(note[0]));
  assert.ok(source.indexOf(note[0])<source.indexOf(following,source.indexOf(group)));
  assert.match(styles,new RegExp('\\.'+p+'-hint\\s*\\{'));
  assert.match(source,/<button type="button" data-lang-btn="en" aria-pressed="true">English<\/button>/);
  assert.match(source,/<button type="button" data-lang-btn="kn" aria-pressed="false" lang="kn">ಕನ್ನಡ<\/button>/);
  assert.equal(source.match(/data-lang-btn=/g)?.length,2);
  assert.deepEqual([...source.matchAll(/data-en="([^"]*)" data-kn="([^"]*)"/g)].map(m=>[m[1],m[2]]),labels);
  assert.deepEqual(descriptor.languages,['en']);
});
