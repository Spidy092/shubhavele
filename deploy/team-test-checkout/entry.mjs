// Executable, default-deny team TEST entry. No route or credentials here.
// Runtime authority manifest is private and must be controller-approved.
import {createTeamTestCheckoutPilot} from './pilot.mjs';
const deny=()=>Response.json({error:'not_found'},{status:404,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive'}});
const unavailable=()=>new Response(null,{status:502});
const receipt=/^[A-Za-z0-9_-]{1,40}$/;
const external=/^(?:order|pay)_[A-Za-z0-9]{1,120}$/;
const approvedHost=x=>typeof x==='string'&&/^https:\/\/team-test-[a-z0-9-]{1,40}\.shubhavele\.life$/.test(x);
const syntheticHost=x=>typeof x==='string'&&/^https:\/\/[a-z0-9-]+\.fictional\.test$/.test(x);
function manifest(env,keySource){
 if(env?.TEAM_TEST_PILOT_APPROVED!=='true'||env.APP_ENV!=='staging'||env.TEAM_TEST_ONLY!=='true'||
    env.RAZORPAY_TEST_ENABLED!=='true'||env.PAYMENT_TEST_PROVIDER!=='razorpay'||typeof env.TEAM_TEST_AUTHORITY_JSON!=='string'||
    env.TEAM_TEST_AUTHORITY_JSON.length>32768)return null;
 try{
  const config=JSON.parse(env.TEAM_TEST_AUTHORITY_JSON);
  if(!config||config.origin!==env.APP_ORIGIN||config.namespace!==env.TEAM_TEST_NAMESPACE||
    !((approvedHost(config.origin)&&config.origin==='https://'+config.namespace+'.shubhavele.life')||(keySource&&syntheticHost(config.origin))))return null;
  return config;
 }catch{return null}
}
// Same official API as the existing transport; another explicit boundary for
// the deploy entry. No arbitrary endpoint, redirects, headers or real key.
export function createHostedTestProviderFetcher(env,config,fetchImpl){
 if(typeof fetchImpl!=='function'||!config||env?.TEAM_TEST_PILOT_APPROVED!=='true'||
    env.APP_ENV!=='staging'||env.TEAM_TEST_ONLY!=='true'||env.PAYMENT_TEST_PROVIDER!=='razorpay'||
    env.RAZORPAY_TEST_ENABLED!=='true'||config.merchantRef!==env.RAZORPAY_TEST_MERCHANT_REF||
    !/^rzp_test_[A-Za-z0-9]{1,118}$/.test(env.RAZORPAY_TEST_KEY_ID||'')||
    !/^[A-Za-z0-9_-]{1,256}$/.test(env.RAZORPAY_TEST_KEY_SECRET||'')||
    !Number.isSafeInteger(config.pricePaisa)||config.pricePaisa<100||config.pricePaisa>100000000||
    String(config.pricePaisa)!==String(env.PAYMENT_PRICE_PAISA))return null;
 const authorization='Basic '+btoa(env.RAZORPAY_TEST_KEY_ID+':'+env.RAZORPAY_TEST_KEY_SECRET);
 return async (url,options)=>{
  try{
   const u=new URL(url),method=options?.method,headers=new Headers(options?.headers);
   if(u.origin!=='https://api.razorpay.com'||u.username||u.password||u.hash||
      options.redirect!=='error'||headers.get('authorization')!==authorization)return unavailable();
   let body;
   if(method==='POST'&&u.pathname==='/v1/orders'&&!u.search){
    if(typeof options.body!=='string'||options.body.length>1024)return unavailable();
    const x=JSON.parse(options.body);
    if(!x||Object.keys(x).sort().join(',')!=='amount,currency,partial_payment,receipt'||
       x.amount!==config.pricePaisa||x.currency!=='INR'||x.partial_payment!==false||
       typeof x.receipt!=='string'||!receipt.test(x.receipt))return unavailable();
    body=JSON.stringify(x);
   }else if(method==='GET'&&u.pathname==='/v1/orders'){
    if(u.searchParams.size!==3||[...u.searchParams.keys()].sort().join(',')!=='count,receipt,skip'||
       !receipt.test(u.searchParams.get('receipt')||'')||u.searchParams.get('count')!=='100'||u.searchParams.get('skip')!=='0')return unavailable();
   }else if(method==='GET'&&!u.search){
    const p=u.pathname.split('/'),id=p[3]||'';
    if(p[1]!=='v1'||!external.test(id)||
      !((p[2]==='orders'&&id.startsWith('order_')&&(p.length===4||(p.length===5&&p[4]==='payments')))||
        (p[2]==='payments'&&id.startsWith('pay_')&&p.length===4)))return unavailable();
   }else return unavailable();
   return await fetchImpl(u.href,{method,redirect:'error',cache:'no-store',signal:options.signal,
     headers:{Accept:'application/json',Authorization:authorization,...(body?{'Content-Type':'application/json'}:{})},...(body?{body}:{})});
  }catch{return unavailable()}
 };
}
export function createHostedTeamTestEntry({fetchImpl,keySource}={}){
 return {async fetch(request,env,ctx){
  try{
   const config=manifest(env,keySource);
   if(!config||new URL(request.url).origin!==config.origin)return deny();
   const providerFetcher=createHostedTestProviderFetcher(env,config,fetchImpl);
   if(!providerFetcher)return deny();
   return await createTeamTestCheckoutPilot(config,{providerFetcher,keySource}).fetch(request,env,ctx);
  }catch{return deny()}
 }};
}
// Explicit deploy entry: existing guarded team application and exact
// provider adapter both must authorize before this native transport can run.
export default createHostedTeamTestEntry({fetchImpl:(url,options)=>fetch(url,options)});
