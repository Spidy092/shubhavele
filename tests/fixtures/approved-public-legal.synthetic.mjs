import { fixture, approve } from './public-policy.synthetic.mjs';
export const live='https://shubhavele.life';
export const manifest={...fixture,origin:live,consentPrivacyUrl:live+'/privacy/',brand:'Shubhavele',
 operator:'Fictional local operator only <&>',operatorType:'Fictional trial identity, no legal entity claimed.',
 salesEmail:'sales@fictional-school-operator.org',supportPhone:null,grievanceName:'Fictional privacy contact',grievanceRole:'Fictional support role',grievancePhone:null,operatorAddress:'Fictional rehearsal address, not a real address.',
 previewTerms:'Fictional local noncommercial use terms. No real charge or service is offered.'};
export const approval=approve('google-legal',manifest);
export const rehearsal={SHUBHAVELE_PAGES_SITE_TARGET:'apex-primary',SHUBHAVELE_PUBLIC_LEGAL_MODE:'local-rehearsal',
 SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:JSON.stringify({manifest,approval})};
export const simulatedMain={CF_PAGES:'1',CF_PAGES_BRANCH:'main',CF_PAGES_URL:'https://shubhavele.pages.dev'};
export const approvedMain={...simulatedMain,SHUBHAVELE_PUBLIC_LEGAL_MODE:'owner-approved-main',SHUBHAVELE_PUBLIC_LEGAL_BUNDLE:rehearsal.SHUBHAVELE_PUBLIC_LEGAL_BUNDLE};
