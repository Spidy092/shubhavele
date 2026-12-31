// LOCAL build only. Never invokes Wrangler or the provider.
import {readFileSync,writeFileSync} from 'node:fs'
import {freezeActivation} from './stage-core.mjs'
const [operation,iso]=process.argv.slice(2)
const activation=freezeActivation(operation,iso),{scheduledTime}=activation
const config=readFileSync(new URL('./publisher.toml',import.meta.url),'utf8')
if(!config.includes('crons = []')||!config.includes('routes = []'))throw Error('Unexpected inactive publisher configuration')
writeFileSync(new URL('./publisher-activation.mjs',import.meta.url),'export default Object.freeze('+JSON.stringify(activation)+')\n',{mode:0o600})
// One exact scheduled UTC minute is enforced by the worker. Cron repeats hourly only until operator removes it.
const d=new Date(scheduledTime)
const cron=d.getUTCMinutes()+' '+d.getUTCHours()+' '+d.getUTCDate()+' '+(d.getUTCMonth()+1)+' *'
writeFileSync(new URL('./publisher-active.toml',import.meta.url),config.replace('crons = []','crons = ["'+cron+'"]'),{mode:0o600})
console.log('Prepared local scheduled-only '+operation+' at '+iso+'; no deployment, no provider writes.')
