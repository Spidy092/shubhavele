// SYS calls this with a complete group and a stable operation UUID.
// On unknown outcomes reconcile the current revision before any retry.
export async function saveCustomerPolicy({group,expectedRevision,operation,value}) {
  try {
    const response=await fetch('/api/super-admin/customer-policy',{
      method:'POST',mode:'same-origin',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/json','X-Policy-Action':'save'},
      body:JSON.stringify({group,expectedRevision,operation,value})
    });
    if(response.status===201){
      const result=await response.json();
      if(result.ok===true&&result.group===group&&result.revision===expectedRevision+1)
        return {ok:true,group,revision:result.revision};
    }
    return {ok:false,reason:({400:'invalid',403:'denied',409:'conflict'})[response.status]??'unavailable'};
  } catch {return {ok:false,reason:'unavailable'};}
}
