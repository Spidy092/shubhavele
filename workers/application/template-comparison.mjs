import { INVITATION_TEMPLATES } from '../shared/invitation-themes.mjs';
import { currentTemplatePins, resolveTemplateVersion } from './template-version.mjs';

// One reviewed, same-occasion renderer comparison. A catalogue ID is not proof
// that its version, customer controls or demo animation can be switched.
const pair=Object.freeze({source:'naadu',target:'classic-ivory'});
const isV1=p=>p?.schema===1&&p.template===1&&p.renderer===1;
// The caller supplies the authoritative invitation pin. A current default
// cannot establish that this saved draft uses the reviewed comparison pair.
const canCompare=draft=>draft?.templateId===pair.source&&
 INVITATION_TEMPLATES[pair.source].category==='wedding'&&INVITATION_TEMPLATES[pair.target].category==='wedding'&&
 isV1(draft._versions)&&isV1(resolveTemplateVersion(pair.source,draft._versions.template))&&
 isV1(currentTemplatePins(pair.target));

export function privateLayoutComparison({draft,id,version,query}){
 if(!canCompare(draft))return query.has('compare')?{unsupported:true}:{draft};
 const base='/preview/'+id+'/';
 const offer={href:base+'?compare='+pair.target+'&v='+version,targetName:INVITATION_TEMPLATES[pair.target].name};
 if(!query.has('compare'))return {draft,notice:offer};
 if(query.getAll('compare').length!==1||query.get('compare')!==pair.target||
    query.getAll('v').length!==1||!/^[1-9][0-9]*$/.test(query.get('v')))return {unsupported:true};
 if(query.get('v')!==String(version))return {draft,notice:{...offer,stale:true},status:409};
 const {ceremonies=[],...renderable}=draft;
 return {
  draft:{...renderable,templateId:pair.target},
  notice:{active:true,href:base,targetName:offer.targetName,
   retainedSections:draft.sections.map(s=>({type:s.type,enabled:s.enabled})),sourceOnlyCeremonies:ceremonies.length},
 };
}
