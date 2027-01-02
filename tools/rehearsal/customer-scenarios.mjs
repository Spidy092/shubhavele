// Run the local evidence for the 22 open Customer scenarios. Passing these
// checks does not establish hosted, field, or physical-device acceptance.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';

const cases = {
  A01: ['customer-catalogue-owner-template-matrix.browser', 'at-a01-little-moon-native.probe', 'at-a01-nam-mane-native.probe'],
  A02: ['customer-native-draft-validation-recovery.browser', 'customer-naadu-capability-joined.browser'],
  A03: ['customer-native-optional-event-details.browser', 'customer-native-v4-cover-content-republish.browser'],
  A05: ['customer-v4-section-reorder.browser', 'customer-section-reorder-native-font.browser'],
  A07: ['customer-native-template-switch.browser', 'customer-template-draft-switch.workerd.test', 'customer-template-comparison-pins.test'],
  B01: ['customer-at-b01-native-save-interruption.browser', 'customer-at-b01-active-precommit-reload.browser'],
  C01: ['payment-sandbox.test', 'customer-payment-strict-readback.browser'],
  C05: ['at-c05-owner-first-publish-retry.browser', 'publication.test'],
  C08: ['customer-atomic-quote-candidate.workerd.test', 'retired-template-availability.test', 'customer-atomic-unpaid-order-pin-fence.workerd.test'],
  E01: ['platform-subdomain-reservation.workerd.test', 'hosting-alias-ledger.workerd.test', 'platform-subdomain-reservation-materialization-delivery-join.workerd.test'],
  E02: ['customer-stable-link-qr.browser'],
  E03: ['hosting-alias-ledger.test', 'hosting-alias-current-delivery-candidate.workerd.test'],
  E04: ['custom-domains.workerd.test', 'domain-claim-preflight.test'],
  E05: ['agent3-wave3-rsvp-domains-overage.workerd.test'],
  E06: ['customer-hosting-grace.browser', 'delivery-calendar-grace-local.workerd.test'],
  E07: ['dot-hosting-date-term-regression.test', 'hosting-lifecycle.test', 'ceremony-lifecycle-proof.test'],
  F01: ['customer-v4-mixed-script-text.browser', 'customer-owned-mixed-script-wording-reflow.browser'],
  F02: ['customer-ceremony-calendar.test', 'customer-named-registration-timezone-native.browser', 'dot-public-ceremony-time.test'],
  F03: ['customer-published-static-fallback.browser'],
  F04: ['naadu-public-optional-motion-fallback.browser', 'save-date-motion-interruption.test'],
  F05: ['customer-keyboard-native-workflow.browser'],
  F06: ['customer-approved-lab-performance.browser'],
};
const selected=process.argv.slice(2);
for(const key of selected) if(!Object.hasOwn(cases,key)) throw new Error('Unknown Customer scenario '+key);
const run=Object.keys(cases).filter(key=>!selected.length||selected.includes(key));
const browser=process.env.LOCAL_CHROMIUM||chromium.executablePath();
const env={...process.env,CUSTOMER_CHECK_LAB_BUDGET:'1',LOCAL_CHROMIUM:browser,PLAYWRIGHT_CHROMIUM_EXECUTABLE:browser,CUSTOMER_PUBLIC_TRIAL_DIST:resolve('dist')};
const invoke=(args,bindings=env)=>{
  const result=spawnSync(process.execPath,args,{env:bindings,stdio:'inherit'});
  if(result.error)throw result.error;
  return result.status===0;
};
const build=['node_modules/astro/bin/astro.mjs','build'];
const failed=[];
const temp=mkdtempSync(join(tmpdir(),'customer-switch-'));
try{
  if(!invoke(build))throw new Error('Customer build failed');
  if(run.includes('A07')){
    env.CUSTOMER_NATIVE_SWITCH_DIST=join(temp,'dist');
    if(!invoke([...build,'--outDir',env.CUSTOMER_NATIVE_SWITCH_DIST],{
      ...env,APP_ENV:'development',AUTH_LOCAL_DEV:'true',APP_ORIGIN:'https://localhost:8788',
      SHUBHAVELE_PAGES_SITE_TARGET:'apex-primary',INVITATION_DESIGN_COPY_LOCAL:'true',INVITATION_DESIGN_SWITCH_LOCAL:'true'
    }))throw new Error('Local switch build failed');
  }
  // Avoid competition with performance measurements. F06 always runs last.
  for(const key of run){
    console.log('AT-'+key);
    if(!invoke(['--test','--test-concurrency=1',...cases[key].map(file=>'tests/'+file+'.mjs')]))failed.push(key);
  }
}finally{
  rmSync(temp,{recursive:true,force:true});
}
if(failed.length){console.error('Failed scenarios',failed);process.exitCode=1;}
