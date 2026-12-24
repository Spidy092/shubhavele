// Shared value contract. Source template IDs are distinct from wedding invitation IDs.
export const SAVE_DATE_IDS=Object.freeze(['rose-post','first-flame','monsoon-plume','blossom-passage','wingbeat','silver-tide','golden-coordinates']);
export const SAVE_DATE_V1_PINS=Object.freeze({schema:1,template:1,renderer:1,sourceRef:'649889157acaca3c871dce74c4b4525ba97fd2b0'});
export const SAVE_DATE_SAMPLE=Object.freeze({first:'Anika',second:'Neel',date:'2027-02-14',city:''});
const dayFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const text=(v,max,required)=>{if(typeof v!=='string')throw new TypeError('invalid_text');const x=v.trim();if((required&&!x)||x.length>max||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(x))throw new TypeError('invalid_text');return x};
export function dateLabel(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))throw new TypeError('invalid_date');const date=new Date(value+'T12:00:00Z');if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==value)throw new TypeError('invalid_date');return dayFormat.format(date)}
export function normalizeSaveDate(templateId,input){if(!SAVE_DATE_IDS.includes(templateId)||!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).sort().join(',')!=='city,date,first,second')throw new TypeError('invalid_save_date');dateLabel(input.date);return {first:text(input.first,64,true),second:text(input.second,64,true),date:input.date,city:text(input.city,80,false)}}
export function freezeSaveDate(templateId,input){return {templateId,pins:{...SAVE_DATE_V1_PINS},draft:normalizeSaveDate(templateId,input)}}
export function validateFrozenSaveDate(value){if(!value||typeof value!=='object'||Object.keys(value).sort().join(',')!=='draft,pins,templateId'||!value.pins||Object.keys(value.pins).sort().join(',')!=='renderer,schema,sourceRef,template'||Object.entries(SAVE_DATE_V1_PINS).some(([k,v])=>value.pins[k]!==v))throw new TypeError('unsupported_save_date_version');return freezeSaveDate(value.templateId,value.draft)}
export const saveDateId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

