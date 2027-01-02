// Exact versioned own-list receipt. A card is not a saved draft.
export const INVITATION_CARDS_VIEW='cards-v1';
const verifiedCard=Symbol('verified invitation list card');
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const cursorPattern=/^[0-9]{1,16}:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const matches=(v,p)=>typeof v==='string'&&p.exec(v)?.[0]===v;
const object=v=>Boolean(v&&typeof v==='object'&&!Array.isArray(v));
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const text=v=>typeof v==='string'&&v.length>0;
const validCursor=v=>matches(v,cursorPattern)&&Number.isSafeInteger(Number(v.split(':',1)[0]));
const validCard=v=>exact(v,['id','templateId','version','updatedAt','title','draftTemplateId','formalCandidate'])&&
 matches(v.id,idPattern)&&text(v.templateId)&&Number.isSafeInteger(v.version)&&v.version>0&&
 Number.isSafeInteger(v.updatedAt)&&v.updatedAt>=0&&typeof v.title==='string'&&
 (v.draftTemplateId===null||text(v.draftTemplateId))&&typeof v.formalCandidate==='boolean';
export function parseInvitationListCards(data,owner,before){
 // Old Worker ignores the opt-in header and sends the original list. Use
 // its pre-existing validation path, never mark its items as card receipts.
 if(!object(data)||!Object.hasOwn(data,'view'))return {kind:'legacy',items:data?.invitations};
 if(!exact(data,['view','ownerId','invitations','pageCursor','nextCursor'])||data.view!==INVITATION_CARDS_VIEW||
    !text(owner)||data.ownerId!==owner||data.pageCursor!==before||
    !(before===null||validCursor(before))||!(data.nextCursor===null||validCursor(data.nextCursor)&&data.nextCursor!==before)||
    !Array.isArray(data.invitations)||data.invitations.length>100||
    !data.invitations.every(validCard)||new Set(data.invitations.map(x=>x.id)).size!==data.invitations.length)return null;
 const older=(a,b)=>a.updatedAt<b.updatedAt||a.updatedAt===b.updatedAt&&a.id<b.id;
 const boundary=before===null?null:{updatedAt:Number(before.split(':',1)[0]),id:before.split(':')[1]};
 if(data.invitations.some((item,i)=>i===0?boundary&&!older(item,boundary):!older(item,data.invitations[i-1])))return null;
 if(data.nextCursor!==null){
   const last=data.invitations.at(-1);
   if(data.invitations.length!==100||!last||data.nextCursor!==last.updatedAt+':'+last.id)return null;
 }
 return {kind:'cards',items:data.invitations.map(item=>Object.freeze({...item,[verifiedCard]:true}))};
}
export const isVerifiedInvitationListCard=item=>item?.[verifiedCard]===true;
