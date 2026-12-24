import {PRINTABLE_EDITOR_ASSETS_V1} from './private-editor-assets-v1.mjs';
import {PRINTABLE_V1,PRINTABLE_CANDIDATES,exact} from '../../../src/printable/private-contract.mjs';
export const PRINTABLE_PRIVATE_EDITOR='/api/printable/editor/';
export const PRINTABLE_PRIVATE_ASSET=PRINTABLE_PRIVATE_EDITOR+'asset/';
export const PRINTABLE_PRIVATE_ORIGIN='https://shubhavele.life';
export const PRINTABLE_ASSET_ROLES=Object.freeze({script:{type:'text/javascript; charset=utf-8',max:1500000},style:{type:'text/css; charset=utf-8',max:200000},display:{type:'font/woff2',max:100000},ui:{type:'font/woff2',max:100000},kannada:{type:'font/woff2',max:100000}});
export const printableAssetKey=sha=>'printable-private-editor-v1/'+sha;
const validSha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const token=x=>typeof x==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(x);
export function printablePrivateRelease(e,now=Date.now()){
 try{
  if(e.APP_ENV!=='production'||e.APP_PRIMARY_HOST_TARGET!=='apex-primary'||e.APP_ORIGIN!==PRINTABLE_PRIVATE_ORIGIN||e.AUTH_PRODUCTION_APPROVED!=='true'||!e.DB||!e.DRAFTS||typeof e.PRINTABLE_PRIVATE_RELEASE!=='string'||!Number.isSafeInteger(now))return null;
  const g=JSON.parse(e.PRINTABLE_PRIVATE_RELEASE),ids=PRINTABLE_CANDIDATES.map(x=>x.id);
  if(!exact(g,['mode','pins','ownerId','templateIds','approvalRef','startsAt','expiresAt','assets'])||g.mode!=='owner-evaluation'||!exact(g.pins,Object.keys(PRINTABLE_V1))||Object.entries(PRINTABLE_V1).some(([k,v])=>g.pins[k]!==v)||!token(g.ownerId)||!token(g.approvalRef)||!Number.isSafeInteger(g.startsAt)||!Number.isSafeInteger(g.expiresAt)||g.startsAt<=0||g.startsAt>now||g.expiresAt<=now||g.expiresAt-g.startsAt>7*86400000||!Array.isArray(g.templateIds)||g.templateIds.length!==ids.length||ids.some(x=>!g.templateIds.includes(x))||!exact(g.assets,Object.keys(PRINTABLE_ASSET_ROLES)))return null;
  if(Object.entries(PRINTABLE_ASSET_ROLES).some(([role,spec])=>{const x=g.assets[role];return !exact(x,['sha256','bytes'])||!validSha(x.sha256)||x.sha256!==PRINTABLE_EDITOR_ASSETS_V1[role].sha256||x.bytes!==PRINTABLE_EDITOR_ASSETS_V1[role].bytes||!Number.isSafeInteger(x.bytes)||x.bytes<1||x.bytes>spec.max;})||new Set(Object.values(g.assets).map(x=>x.sha256)).size!==Object.keys(PRINTABLE_ASSET_ROLES).length)return null;
  return Object.freeze(g);
 }catch{return null;}
}
export function printableReleaseFingerprint(g){return [g.approvalRef,g.startsAt,g.expiresAt,...Object.keys(PRINTABLE_ASSET_ROLES).map(k=>g.assets[k].sha256)].join(':');}
