import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cases = [
  {
    "id": "emerald-arch",
    "p": "ea",
    "outer": true,
    "following": "</section>",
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
        "Venue",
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
    "id": "lotus-lights",
    "p": "ll",
    "outer": true,
    "following": "<h2 id=\"details-title\"",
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
        "Venue",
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
    "id": "mysuru-royal",
    "p": "mr",
    "outer": true,
    "following": "<p class=\"mr-kicker mr-rv\" data-scroll-reveal>The Proclamation</p>",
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
        "Venue",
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
    "id": "temple-doors",
    "p": "td",
    "outer": true,
    "following": "<h2 id=\"details-title\" class=\"td-title\"",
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
        "Venue",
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
    "id": "nam-mane",
    "p": "nm",
    "outer": false,
    "following": "<div class=\"nm-section-head nm-rv\" data-scroll-reveal>",
    "labels": [
      [
        "At our doorway",
        "ನಮ್ಮ ಹೊಸ್ತಿಲಲ್ಲಿ"
      ],
      [
        "Until We Open the Door",
        "ಶುಭ ದಿನದ ಎಣಿಕೆ"
      ],
      [
        "Countdown to the Threshold",
        "ಹೊಸ್ತಿಲ ಕ್ಷಣಗಣನೆ"
      ],
      [
        "Keys, Coffee &amp; Courtyard",
        "ಹೊಸ ಮನೆಯ ಪಯಣ"
      ],
      [
        "Our New Home",
        "ನಮ್ಮ ಹೊಸ ಮನೆ"
      ],
      [
        "The Story of This House",
        "ಈ ಮನೆಯ ಕಥೆ"
      ],
      [
        "An Unhurried Afternoon",
        "ದಿನದ ವೇಳಾಪಟ್ಟಿ"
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
        "Doorstep &amp; Directions",
        "ಮನೆಯ ವಿಳಾಸ"
      ],
      [
        "Find Our Home",
        "ನಮ್ಮ ಮನೆಯ ವಿಳಾಸ"
      ],
      [
        "Corners of the House",
        "ಮನೆಯ ನೋಟಗಳು"
      ],
      [
        "Inside Nam Mane",
        "ನಮ್ಮ ಮನೆಯ ಚಿತ್ರಗಳು"
      ],
      [
        "Notes for the New Home",
        "ಹೊಸ ಮನೆಗೆ ಶುಭಾಶಯ"
      ],
      [
        "House Blessings",
        "ಮನೆಗೆ ಶುಭಾಶಯಗಳು"
      ],
      [
        "Bless this home",
        "ಈ ಮನೆಗೆ ಆಶೀರ್ವಾದ"
      ]
    ]
  },
  {
    "id": "sealed-in-gold",
    "p": "sig",
    "outer": true,
    "following": "<div class=\"sig-dayof-banner\"",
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
        "Venue",
        "ಸ್ಥಳ"
      ],
      [
        "Wishes in Gold",
        "ಚಿನ್ನದ ಶುಭಾಶಯಗಳು"
      ],
      [
        "A little blessing",
        "ಒಂದು ಚಿಕ್ಕ ಆಶೀರ್ವಾದ"
      ]
    ]
  },
  {
    "id": "peacock-hall-3d",
    "p": "ph",
    "outer": true,
    "following": "<div class=\"ph-dayof-banner\"",
    "labels": [
      [
        "Celebration Events",
        "ಸಂಭ್ರಮದ ಕಾರ್ಯಕ್ರಮಗಳು"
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
        "Venue",
        "ಸ್ಥಳ"
      ],
      [
        "Wishes in Teal",
        "ನವಿಲು ಶುಭಾಶಯಗಳು"
      ],
      [
        "A little blessing",
        "ಒಂದು ಚಿಕ್ಕ ಆಶೀರ್ವಾದ"
      ]
    ]
  }
];
for (const {id,p,outer,following,labels} of cases) test(id+' exposes the selected-label language scope',()=>{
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
  const groupEnd=source.indexOf('</div>',source.indexOf(group));
  const barEnd=outer?source.indexOf('</div>',groupEnd+6):groupEnd;
  assert.ok(barEnd>=0 && barEnd<source.indexOf(note[0]));
  assert.ok(source.indexOf(note[0])<source.indexOf(following,source.indexOf(group)));
  assert.match(styles,new RegExp('\\.'+p+'-hint\\s*\\{'));
  assert.match(source,/<button type="button" data-lang-btn="en" aria-pressed="true">English<\/button>/);
  assert.match(source,/<button type="button" data-lang-btn="kn" aria-pressed="false" lang="kn">ಕನ್ನಡ<\/button>/);
  assert.equal(source.match(/data-lang-btn=/g)?.length,2);
  assert.deepEqual([...source.matchAll(/data-en="([^"]*)"\s+data-kn="([^"]*)"/g)].map(m=>[m[1],m[2]]),labels);
  assert.deepEqual(descriptor.languages,['en','kn']);
});
