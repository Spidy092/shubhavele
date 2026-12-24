import {mountPrintableAccountEntry} from '../normal-entry.mjs';
const root=document.getElementById('normal-printable'),notice=document.getElementById('printable-entry-notice');
if(root&&notice)void mountPrintableAccountEntry({root,notice,fontUrls:[root.dataset.fontDisplay,root.dataset.fontUi,root.dataset.fontKannada]});
