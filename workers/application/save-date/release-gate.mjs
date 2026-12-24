import {SAVE_DATE_IDS,SAVE_DATE_V1_PINS} from '../../../src/lib/save-date-draft-contract.mjs';
// Deployment must supply an exact independently approved private evaluation manifest.
// This source alone cannot release a public product or enable payment/hosting.
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.slice().sort().join(',');
export function saveDateRelease(env,now=Date.now()){
 try{
  const origin=new URL(env.APP_ORIGIN);
  if(!env.DB||!env.DRAFTS||!Number.isSafeInteger(now)||origin.origin!==env.APP_ORIGIN)return null;
  if(env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.SAVE_DATE_PRIVATE_DRAFTS==='true'&&['localhost','127.0.0.1','[::1]'].includes(origin.hostname))return Object.freeze({mode:'local-development',templateIds:[...SAVE_DATE_IDS],expiresAt:Number.MAX_SAFE_INTEGER,ownerId:null});
  if(env.APP_ENV!=='production'||env.APP_PRIMARY_HOST_TARGET!=='apex-primary'||env.APP_ORIGIN!=='https://shubhavele.life'||env.AUTH_PRODUCTION_APPROVED!=='true'||typeof env.SAVE_DATE_PRIVATE_RELEASE!=='string')return null;
  const v=JSON.parse(env.SAVE_DATE_PRIVATE_RELEASE);
  if(!exact(v,['mode','pins','ownerId','templateIds','approvalRef','startsAt','expiresAt'])||v.mode!=='owner-evaluation'||!exact(v.pins,Object.keys(SAVE_DATE_V1_PINS))||Object.entries(SAVE_DATE_V1_PINS).some(([k,value])=>v.pins[k]!==value)||typeof v.ownerId!=='string'||! /^[a-zA-Z0-9_-]{1,128}$/.test(v.ownerId)||typeof v.approvalRef!=='string'||! /^[a-zA-Z0-9_.:-]{1,128}$/.test(v.approvalRef)||!Number.isSafeInteger(v.startsAt)||!Number.isSafeInteger(v.expiresAt)||v.startsAt<=0||v.startsAt>now||v.expiresAt<=now||v.expiresAt<=v.startsAt||!Array.isArray(v.templateIds)||!v.templateIds.length||new Set(v.templateIds).size!==v.templateIds.length||!v.templateIds.every(x=>SAVE_DATE_IDS.includes(x)))return null;
  return Object.freeze({mode:v.mode,ownerId:v.ownerId,templateIds:Object.freeze([...v.templateIds]),expiresAt:v.expiresAt,approvalRef:v.approvalRef});
 }catch{return null}
}
export const permittedTemplate=(gate,id)=>Boolean(gate?.templateIds.includes(id));
export const permittedSubject=(gate,identity)=>Boolean(gate&&(gate.mode==='local-development'||identity?.id===gate.ownerId&&identity.emailVerified===true));

