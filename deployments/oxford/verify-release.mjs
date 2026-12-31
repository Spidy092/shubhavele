import {readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import historical from './grant-generation-1.mjs'
import generation2 from './grant-generation-2.mjs'
import prior from './grant-previous.mjs'
import next from './grant-revision.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
for (const [grant,folder,count] of [[historical,'old-release',22],[generation2,'generation-2-release',22],[prior,'generation-3-release',22],[next,'release',23]]) {
 const names=readdirSync(new URL(folder+'/',import.meta.url)).sort()
 if(names.length!==count||JSON.stringify(names)!==JSON.stringify(Object.keys(grant.files).sort()))throw Error('Unexpected Oxford file set')
 const files={}
 for(const name of names){const v=grant.files[name],hash=sha(readFileSync(new URL(folder+'/'+name,import.meta.url)));if(hash!==v.sha)throw Error('Oxford source error '+name);files[name]={mime:v.mime,sha:hash}}
 if(sha(JSON.stringify(files))!==grant.release)throw Error('Release digest mismatch')
}
if(historical.release!=='3df862f2e51da9517122c8ad66437e17feb1bd27624851e9f1f7702deb2e6b6d'||generation2.release!=='8ef985d5fe81d0a4e34ef9d4386dc08f272e5870fe910397b13e4b3d3cd03a22'||prior.release!=='7e365fe5cb3c8617c8cb4fdb0444d29503121a5f1ddace53d77901a9ba28773a'||next.release!=='5cc2e265938651ca952938622ef591ef474b4996bd4433e9df367d53a7d6ecc1'||historical.generation!==1||generation2.generation!==2||prior.generation!==3||next.generation!==4||prior.files['index.html'].sha===next.files['index.html'].sha)throw Error('Unreviewed Oxford release')
const unchanged=Object.keys(prior.files).filter(name=>name!=='index.html')
if(unchanged.some(name=>next.files[name]?.sha!==prior.files[name].sha||next.files[name]?.mime!==prior.files[name].mime)||!next.files['og-social.jpeg']||Object.keys(next.files).filter(name=>!Object.hasOwn(prior.files,name)).join()!=='og-social.jpeg')throw Error('Unapproved Oxford metadata-only delta')
console.log('Exact Oxford grants and 89 historical/previous/new file hashes verified')
