// LOCAL build only. Never invokes Wrangler or the provider.
import {readFileSync,writeFileSync} from 'node:fs'
const [operation,iso]=process.argv.slice(2)
if(!['forward','rollback'].includes(operation)||!iso||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(iso))throw Error('Use forward or rollback and an exact future UTC minute YYYY-MM-DDTHH:mm:00.000Z')
const scheduledTime=Date.parse(iso),now=Date.now()
if(!Number.isSafeInteger(scheduledTime)||new Date(scheduledTime).toISOString()!==iso||scheduledTime%60000||scheduledTime<now+2*60000||scheduledTime>now+30*60000)throw Error('Choose a UTC minute 2-30 minutes ahead of current time')
const config=readFileSync(new URL('./publisher.toml',import.meta.url),'utf8')
if(!config.includes('crons = []')||!config.includes('routes = []'))throw Error('Unexpected inactive publisher configuration')
writeFileSync(new URL('./publisher-activation.mjs',import.meta.url),'export default Object.freeze('+JSON.stringify({operation,scheduledTime})+')\n',{mode:0o600})
// One exact scheduled UTC minute is enforced by the worker. Cron repeats hourly only until operator removes it.
const d=new Date(scheduledTime)
const cron=d.getUTCMinutes()+' '+d.getUTCHours()+' '+d.getUTCDate()+' '+(d.getUTCMonth()+1)+' *'
writeFileSync(new URL('./publisher-active.toml',import.meta.url),config.replace('crons = []','crons = ["'+cron+'"]'),{mode:0o600})
console.log('Prepared local scheduled-only '+operation+' at '+iso+'; no deployment, no provider writes.')
