import {readFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import prior from './grant-previous.mjs'
import next from './grant-revision.mjs'
const sha=b=>createHash('sha256').update(b).digest('hex')
for (const [grant,folder] of [[prior,'old-release'],[next,'release']]) {
 const names=readdirSync(new URL(folder+'/',import.meta.url)).sort()
 if(names.length!==22||JSON.stringify(names)!==JSON.stringify(Object.keys(grant.files).sort()))throw Error('Unexpected Oxford file set')
 const files={}
 for(const name of names){const v=grant.files[name],hash=sha(readFileSync(new URL(folder+'/'+name,import.meta.url)));if(hash!==v.sha)throw Error('Oxford source error '+name);files[name]={mime:v.mime,sha:hash}}
 if(sha(JSON.stringify(files))!==grant.release)throw Error('Release digest mismatch')
}
if(next.release!=='8ef985d5fe81d0a4e34ef9d4386dc08f272e5870fe910397b13e4b3d3cd03a22'||prior.generation!==1||next.generation!==2)throw Error('Unreviewed Oxford release')
console.log('Exact Oxford grants and 44 old/new file hashes verified')
