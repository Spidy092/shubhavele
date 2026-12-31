import {readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import historical from './grant-generation-1.mjs'
import prior from './grant-previous.mjs'
import next from './grant-revision.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
for (const [grant,folder] of [[historical,'old-release'],[prior,'generation-2-release'],[next,'release']]) {
 const names=readdirSync(new URL(folder+'/',import.meta.url)).sort()
 if(names.length!==22||JSON.stringify(names)!==JSON.stringify(Object.keys(grant.files).sort()))throw Error('Unexpected Oxford file set')
 const files={}
 for(const name of names){const v=grant.files[name],hash=sha(readFileSync(new URL(folder+'/'+name,import.meta.url)));if(hash!==v.sha)throw Error('Oxford source error '+name);files[name]={mime:v.mime,sha:hash}}
 if(sha(JSON.stringify(files))!==grant.release)throw Error('Release digest mismatch')
}
if(historical.release!=='3df862f2e51da9517122c8ad66437e17feb1bd27624851e9f1f7702deb2e6b6d'||prior.release!=='8ef985d5fe81d0a4e34ef9d4386dc08f272e5870fe910397b13e4b3d3cd03a22'||next.release!=='7e365fe5cb3c8617c8cb4fdb0444d29503121a5f1ddace53d77901a9ba28773a'||historical.generation!==1||prior.generation!==2||next.generation!==3||prior.files['index.html'].sha===next.files['index.html'].sha)throw Error('Unreviewed Oxford release')
console.log('Exact Oxford grants and 66 historical/previous/new file hashes verified')
