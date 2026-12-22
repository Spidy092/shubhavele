import {access, appendFile, writeFile} from 'node:fs/promises';
await access('dist/app/index.html');
await access('dist/app/studio.js');
await writeFile('dist/robots.txt', 'User-agent: *\nDisallow: /\n');
await appendFile('dist/_headers', '\n/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n');
