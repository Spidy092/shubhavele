// Explicitly invoked local-only rehearsal entry. Not a production Worker.
import {createApp} from '../../workers/application/index.mjs';
const uuid='[a-f0-9-]{36}', id='shv_[a-f0-9]{32}';
const invitation=new RegExp('^/api/invitations/'+uuid+'(?:/(?:orders|publication))?$');
const orders=new RegExp('^/api/orders/'+id+'(?:/verify-razorpay)?$');
const preview=new RegExp('^/preview/'+uuid+'(?:/checkout/'+id+')?/?$');
const read=method=>method==='GET'||method==='HEAD';
const deny=()=>Response.json({error:'local_test_route_unavailable'},{status:404,headers:{'Cache-Control':'no-store'}});
const readApi=new Set(['/api/templates','/api/invitations','/api/auth/get-session','/api/auth/capabilities']);
const writeApi=new Set(['/api/auth/sign-in/email','/api/auth/sign-out','/api/invitations/claim-local','/api/invitations/create-intent','/api/invitations']);
export default {
 async fetch(req,env,ctx){
  const url=new URL(req.url),p=url.pathname,m=req.method;
  const loopback=url.origin==='http://127.0.0.1:8789'&&env.LOCAL_GUEST;
  if(env.APP_ORIGIN!==url.origin||(!loopback&&url.origin!=='https://127.0.0.1:'+url.port)||
     env.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.LOCAL_TEST_MOUNT!=='true')return deny();
  if(loopback&&read(m)&&/^\/i\/[a-f0-9-]{36}\/$/.test(p))return env.LOCAL_GUEST.fetch(new Request(url,{method:m}));
  // Bootstrap only: internal runner uses a fresh random secret; browser may
  // neither enroll additional users nor obtain captured email.
  if(p==='/api/auth/sign-up/email'||p==='/api/auth/verify-email'){
   if(req.headers.get('X-Local-Fixture-Bootstrap')!==env.LOCAL_FIXTURE_BOOTSTRAP)return deny();
  }else if(p==='/api/auth/sign-in/email'){
   if(m!=='POST')return deny();
   let body;try{body=await req.clone().json()}catch{return deny()}
   if(body?.email!==env.LOCAL_FIXTURE_EMAIL)return deny();
  }else{
   const owned=invitation.test(p)&&(
     read(m)||(m==='PUT'&&!p.endsWith('/orders')&&!p.endsWith('/publication'))||
     (m==='POST'&&p.endsWith('/orders')));
   const payment=orders.test(p)&&(read(m)||m==='POST');
   const allowed=(read(m)&&(readApi.has(p)||preview.test(p)))||
     (m==='POST'&&writeApi.has(p))||owned||payment;
   if(!allowed){
    if(read(m)&&!p.startsWith('/api/')&&!p.startsWith('/i/')&&!p.startsWith('/share-preview/')&&!p.startsWith('/preview/'))
     return env.LOCAL_STATIC.fetch(req);
    return deny();
   }
  }
  const app=createApp({razorpayTestFetcher:(url,options)=>env.LOCAL_TEST_PROVIDER.fetch(new Request(url,options))});
  const result=await app.fetch(req,env,ctx);
  if(loopback&&result.ok&&m==='POST'&&orders.test(p)){
   const status=await result.clone().json().catch(()=>null);
   if(status?.entitled===true&&status.status==='paid'){
    const pending=[];
    await app.scheduled({},env,{waitUntil:task=>pending.push(task)});
    await Promise.all(pending);
    // Calendar publication records the first upload before queuing its fixed expiry.
    if(env.TEST_HOSTING_CALENDAR_FIRST_EMITTER==='local-v1')await app.scheduled({},env,ctx);
   }
  }
  return result;
 }
 // No scheduler, public delivery, webhook, or production exports.
};
