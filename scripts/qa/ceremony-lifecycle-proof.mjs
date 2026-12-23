// Read one private synthetic JSON input; write static HTML to stdout. No network.
import {readFile} from 'node:fs/promises';
import {renderStatusProof} from '../../src/studio/ceremony-lifecycle-proof.mjs';
try {
 if(process.argv.length!==3)throw Error('Pass one status-proof JSON fixture path.');
 const raw=await readFile(process.argv[2]);if(raw.byteLength>128*1024)throw Error('Input too large.');
 process.stdout.write(renderStatusProof(JSON.parse(raw.toString('utf8'))));
} catch {console.error('Could not generate the private proof. Check the owner-confirmed revision, function states, local dates and UTC instants.');process.exitCode=2;}
