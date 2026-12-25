// Offline evidence validator for a pair of independently isolated products.
// It cannot attest real resource identity, recover bytes, or authorize routing.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkRestoreEvidence } from './restore-preflight.mjs';

const products = ['customer-invitations','photo-studio'];
const distinct = values => new Set(values).size === values.length;
const blocked = codes => ({status:'blocked',codes});

/**
 * Compare one complete restore evidence envelope per product. All group and
 * binding references must be canonical within their respective namespaces.
 * The single-product checker remains authoritative for each envelope.
 */
export function checkRestoreIsolation(input) {
  const restores=input?.restores;
  if (!Array.isArray(restores) || restores.length!==products.length) {
    return blocked(['both-product-restores-required']);
  }
  const byProduct = new Map(restores.map(record=>[record?.scope?.product,record]));
  if (byProduct.size!==products.length || !products.every(product=>byProduct.has(product))) {
    return blocked(['both-product-restores-required']);
  }
  const codes=[];
  // Don't examine unchecked references; failures contain only fixed codes
  // and the known product discriminator, never caller-controlled names.
  const checked=products.map(product=>{
    const record=byProduct.get(product);
    const result=checkRestoreEvidence(record);
    if(result.status!=='evidence-complete') {
      codes.push(...result.codes.map(code=>product+':'+code));
    }
    return record;
  });
  if(codes.length)return blocked(codes);

  const groups=checked.flatMap(record=>[record.source.groupRef,record.target.groupRef]);
  const bindings=checked.flatMap(record=>record.inventory.flatMap(entry=>[entry.sourceRef,entry.targetRef]));
  if(!distinct(groups))codes.push('cross-product-group-reuse');
  if(!distinct(bindings))codes.push('cross-product-binding-reuse');
  // A pass proves agreement of supplied references and per-product records
  // only; it cannot rule out different aliases for the same cloud resource.
  return codes.length?blocked(codes):{status:'isolation-evidence-complete',codes:[]};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  let result;
  try { result=checkRestoreIsolation(JSON.parse(readFileSync(0,'utf8'))); }
  catch { result=blocked(['invalid-isolation-evidence']); }
  process.stdout.write(JSON.stringify(result)+'\n');
  if(result.status!=='isolation-evidence-complete')process.exitCode=1;
}
