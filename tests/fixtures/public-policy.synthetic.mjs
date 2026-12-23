import {checkPolicy} from '../../tools/rehearsal/public-policy-preflight.mjs';
// Test-only fictional content; no site is fetched, no email or payment is sent.
export const origin='https://fictional-school-operator.org', fixture={
 schema:1,environment:'production-candidate',origin,consentPrivacyUrl:origin+'/privacy/',brand:'Fictional fixture',
 operator:'Fictional party',supportEmail:'support@fictional-school-operator.org',grievanceEmail:'privacy@fictional-school-operator.org',
 effectiveDate:'2025-02-02',description:'Show the fictional archive.',googleDataUse:'Fixture: use email for sign-in.',
 privacy:{collection:'Fixture collection explanation.',purposes:'Fixture purposes.',sharing:'Fixture sharing.',retention:'Fixture retention.',deletion:'Fixture deletion.'},
};
export const commercial={service:'Synthetic rehearsal only',currency:'INR',pricePaise:101,term:'Fixture term',
 terms:'Fictional terms.',refunds:'Fictional refund rule.',cancellations:'Fictional cancellation rule.'};
export function approve(profile,m){return {profile,decision:'owner-approved',approvedOn:'2025-02-01',
 reference:'Synthetic test review; never an actual business approval.',sha256:checkPolicy(profile,m).sha256};}
