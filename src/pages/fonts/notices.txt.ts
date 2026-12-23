import type { APIRoute } from 'astro';
// ?raw preserves the original notice text in the deployed artifact, without a
// font rewrite or client-side request to a third-party typography service.
import cormorant from '../../../node_modules/@fontsource-variable/cormorant-garamond/LICENSE?raw';
import dm from '../../../node_modules/@fontsource-variable/dm-sans/LICENSE?raw';
import noto from '../../../node_modules/@fontsource/noto-sans-kannada/LICENSE?raw';
import barlow from '../../../node_modules/@fontsource/barlow-condensed/LICENSE?raw';
import pinyon from '../../templates/bengaluru-in-bloom/assets/pinyon-OFL.txt?raw';
import fraunces from '../../templates/midnight-groove/assets/Fraunces-OFL.txt?raw';

const records: [string,string][] = [
  ['Cormorant Garamond',cormorant], ['DM Sans',dm], ['Noto Sans Kannada',noto], ['Barlow Condensed',barlow],
  ['Pinyon Script (Bengaluru in Bloom)',pinyon], ['Fraunces (Midnight Groove)',fraunces],
];
export const GET: APIRoute = () => new Response([
  'Shubhavele | notices for font files distributed with this static catalogue',
  'The licence texts below apply to font software, not to invitation artwork, music, images or customer content.',
  'Additional original notices: /fonts/deepa/jost-OFL.txt, /fonts/deepa/marcellus-OFL.txt, /fonts/mallige/fraunces-OFL.txt, /fonts/mallige/karla-OFL.txt.',
  ...records.map(([name,notice])=>name+'\n'+'='.repeat(name.length)+'\n'+notice),
].join('\n\n')+'\n',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
