import previous from './grant-previous.mjs'
import revised from './grant-revision.mjs'
const releases=[previous,revised]
const grant=previous
const prefix='/i/'+grant.id+'/'
export const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
export const reject=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
export default {async fetch(request,env){
 const url=new URL(request.url)
 if(url.origin!=='https://shubhavele.life'||!url.pathname.startsWith(prefix))return reject(404)
 if(!['GET','HEAD'].includes(request.method))return reject(405)
 const file=url.pathname.slice(prefix.length)||'index.html'
 if(!releases.some(g=>Object.hasOwn(g.files,file)))return reject(404)
 try{
 const key='live/'+grant.id+'/index.html'
 const html=file==='index.html'
 const live=html?await env.PUBLISHED_HTML.get(key):await env.PUBLISHED_HTML.head(key)
 const meta=live?.customMetadata
 const selected=releases.find(g=>meta&&meta.release===g.release&&meta.generation===String(g.generation))
 if(!selected||meta.kind!=='live'||meta.publicId!==selected.id||meta.sponsor!==selected.sponsor||meta.type!=='sponsored'||(meta.expiresAt!==undefined&&!(Number(meta.expiresAt)>Date.now())))return reject(404)
 if(!Object.hasOwn(selected.files,file))return reject(404)
 const obj=html?live:await env.ASSETS_R2.get('builds/'+selected.release+'/'+file)
 if(!obj)return reject(503)
 const bytes=await obj.arrayBuffer(),def=selected.files[file]
 return await approvedApexResponse(request,file,bytes,def)
 }catch{return reject(503)}
}}

// Shared exact byte/hash and response contract; underlying source remains separately authorized.
export async function approvedApexResponse(request,file,bytes,def){
 const html=file==='index.html'
 if(await hash(bytes)!==def.sha)return reject(503)
 const headers=new Headers({'Content-Type':def.mime,'Cache-Control':'public, no-cache, must-revalidate','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','ETag':'"'+def.sha+'"'})
 if(html)headers.set('Content-Security-Policy',"default-src 'none'; script-src https://shubhavele.life"+prefix+"story.js; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'")
 if(file==='crescendo.ics')headers.set('Content-Disposition','attachment; filename="Crescendo-2027.ics"')
 if(request.headers.get('if-none-match')===headers.get('etag'))return new Response(null,{status:304,headers})
 return new Response(request.method==='HEAD'?null:bytes,{headers})
}
