// Same-origin normal customer session only; no custom credentials or local account data.
export function printablePrivateClient(){
 const req=async(path,method='GET',body)=>{const r=await fetch('/api/printable/'+path,{method,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})});let data;try{data=await r.json()}catch{data={error:'service_unavailable'}}if(!r.ok)throw Object.assign(Error(data.error||'service_unavailable'),{status:r.status});return data};
 return {capabilities:()=>req('capabilities'),list:()=>req('drafts'),claim:b=>req('drafts/claim','POST',b),update:(id,b)=>req('drafts/'+encodeURIComponent(id),'PUT',b),get:id=>req('drafts/'+encodeURIComponent(id))};
}
