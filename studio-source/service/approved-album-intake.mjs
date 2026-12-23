/**
 * Import a Desk manifest only after the caller has loaded the exact approved
 * gallery revision and verified original bytes in the authorized studio.
 * Browser JSON alone is never an approval, asset grant, or print order.
 */
const fingerprint=/^sha256:([a-f0-9]{64})$/;
const need=(ok,code)=>{if(!ok)throw Object.assign(new Error(code),{code});};
export function approvedAlbumIntake({scope,albumId,manifest,frozen,originals}={}){
  const {studioId,projectId,galleryId,revision,approval,approvalId}=frozen??{};
  need([studioId,projectId,galleryId,albumId].every(x=>typeof x==='string'&&x.length>0)&&studioId===scope?.studioId&&projectId===scope?.projectId,'ALBUM_SCOPE');
  const count=approval?.assetIds?.length;
  need(Number.isSafeInteger(revision?.version)&&revision.version>0&&approval?.version===revision.version&&
       typeof approval.approvedAt==='string'&&approval.approvedAt&&typeof approvalId==='string'&&approvalId&&
       Array.isArray(approval.assetIds)&&count>0&&count<=2500,'COUPLE_APPROVAL_REQUIRED');
  need(manifest?.studio===studioId&&manifest.project===projectId&&manifest.gallery===galleryId&&
       manifest.revision===revision.version&&manifest.approvedAt===approval.approvedAt,'APPROVED_VERSION_MISMATCH');
  need(Array.isArray(manifest.records)&&manifest.records.length===count&&Array.isArray(revision.items)&&
       revision.items.length<=2500&&Array.isArray(originals)&&originals.length<=2500,'INVALID_SELECTION');
  const items=new Map(),sources=new Map();
  for(const x of revision.items){
    need(typeof x?.assetId==='string'&&typeof x.fileName==='string'&&x.fileName&&!items.has(x.assetId),'AMBIGUOUS_GALLERY_ITEM');
    items.set(x.assetId,x);
  }
  for(const x of originals){
    if(x?.studioId!==studioId||x.projectId!==projectId)continue;
    const key=JSON.stringify([x.assetId,x.versionId]);
    need(!sources.has(key),'AMBIGUOUS_ORIGINAL');
    sources.set(key,x);
  }
  const selected=new Set();
  const photos=Array.from(approval.assetIds,(assetId,i)=>{
    const x=items.get(assetId), provided=manifest.records[i], digest=fingerprint.exec(assetId)?.[1];
    need(x&&!selected.has(assetId),'INVALID_COUPLE_PICKS');
    selected.add(assetId);
    need(digest,'ORIGINAL_FINGERPRINT_REQUIRED');
    need(provided?.assetId===assetId&&provided.fileName===x.fileName&&provided.sourceSHA256===digest&&
         (provided.ceremony??'')===(x.ceremony??''),'MANIFEST_CHANGED');
    // Content address is the frozen source version. A review-sized PNG is not an original.
    const source=sources.get(JSON.stringify([assetId,assetId]));
    need(source?.kind==='verified-original'&&source.sha256===digest&&typeof source.sourceRef==='string'&&source.sourceRef,'ORIGINAL_UNAVAILABLE');
    return Object.freeze({assetId,versionId:assetId,sourceRef:source.sourceRef,sha256:digest,fileName:x.fileName});
  });
  return Object.freeze({state:'draft',studioId,projectId,galleryId,albumId,revision:revision.version,approvalId,photos:Object.freeze(photos)});
}
