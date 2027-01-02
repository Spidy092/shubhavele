import grant from './grant-previous.mjs'
import revised from './grant-revision.mjs'
import apexDelivery from './delivery-two-generations.mjs'

// Keep the previously verified apex delivery and immutable R2 publication unchanged.
// No wildcard host, arbitrary slug, provider request, or public publishing operation.
const apex='https://shubhavele.life/i/'+grant.id+'/'
const apexOrigin='https://shubhavele.life'
const subdomain='https://oxford-crescendo-2027.shubhavele.life'
const reject=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}})
const expectedCsp="default-src 'none'; script-src "+apex+"story.js; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
const subdomainCsp="default-src 'none'; script-src "+subdomain+"/story.js; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"

export function withApexDelivery(apexDelivery){return {async fetch(request,env){
 const url=new URL(request.url)
 if(url.origin===apexOrigin)return apexDelivery.fetch(request,env)
 if(url.origin!==subdomain)return reject(404)
 if(!['GET','HEAD'].includes(request.method))return reject(405)
 const root=url.pathname==='/'
 const file=root?'index.html':url.pathname.slice(1)
 // A subdomain invitation has one canonical HTML entry. Exact listed sidecars only.
 if(!root&&file==='index.html')return reject(404)
 if(!Object.hasOwn(grant.files,file)&&!Object.hasOwn(revised.files,file))return reject(404)
 // This is an in-process function call, NOT fetch() to the apex or any other network.
 const result=await apexDelivery.fetch(new Request(apex+file,{method:request.method,headers:request.headers}),env)
 if(!root||![200,304].includes(result.status))return result
 // Fail closed if the audited source CSP changes; only exact script URL is allowed.
 if(result.headers.get('content-security-policy')!==expectedCsp)return reject(503)
 const headers=new Headers(result.headers)
 headers.set('content-security-policy',subdomainCsp)
 headers.set('link','<'+subdomain+'/>; rel="canonical"')
 return new Response(result.body,{status:result.status,statusText:result.statusText,headers})
}}}

export default withApexDelivery(apexDelivery)
