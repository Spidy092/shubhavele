// Proposed technical adapter only; no settings producer, stored schema,
// template registry, runtime player, track URL, or rights authority.
import {resolveOpeningMusicPreference,evaluateOpeningMusicIntent} from './invitation-music-preference.mjs';

const PIN_KEYS=['templateId','schema','template','renderer'];
const ASSIGNMENT_KEYS=[...PIN_KEYS,'assignmentRevision','trackRef','dependencyRevision','enabled'];
const RIGHTS_KEYS=[...ASSIGNMENT_KEYS,'decisionRevision','observedAt','allowed'];
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(v))&&
  Reflect.ownKeys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)&&
    Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
const opaque=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const stamp=v=>positive(v)&&v<=8640000000000000;
const validPins=v=>opaque(v.templateId)&&['schema','template','renderer'].every(k=>positive(v[k]));
const matches=(a,b,keys)=>keys.every(k=>a[k]===b[k]);
const assignmentValid=a=>exact(a,ASSIGNMENT_KEYS)&&validPins(a)&&positive(a.assignmentRevision)&&
  opaque(a.trackRef)&&positive(a.dependencyRevision)&&typeof a.enabled==='boolean';

// Inputs are exclusively for a future trusted server-side adapter. Having the
// right shape proves no actor, license, capability, or historical custody.
// Caller must establish actual exact template pins, explicit current rights
// scope and source freshness. No product version is authorized by this module.
export function resolveInvitationMusicAssignment(input){
  const unavailable=reason=>Object.freeze({capability:false,assignment:null,reason,
    preference:Object.freeze(resolveOpeningMusicPreference(false,undefined))});
  if(!input||!exact(input,['mode','expectedPins','configuredAssignment','storedAssignment','rights','requestReceivedAt','now','ownerChoice']))
    return unavailable('unavailable');
  const {mode,expectedPins,configuredAssignment,storedAssignment,rights,requestReceivedAt,now,ownerChoice}=input;
  if(!['new','stored'].includes(mode)||!exact(expectedPins,PIN_KEYS)||!validPins(expectedPins)||
     !stamp(requestReceivedAt)||!stamp(now)||requestReceivedAt>now)
    return unavailable('unavailable');

  // Existing drafts and frozen revisions always use their stored exact
  // assignment (including explicit absence). Never fall forward to mutable
  // configuration, including when a previously silent site is reopened.
  if(mode==='new'&&storedAssignment!==undefined)return unavailable('unavailable');
  const assignment=mode==='stored'?storedAssignment:configuredAssignment;
  if(!assignmentValid(assignment)||!matches(assignment,expectedPins,PIN_KEYS))
    return unavailable('unavailable');
  if(assignment.enabled!==true)return unavailable('assignment-off');

  // Current independent rights/withdrawal decision must cover the very same
  // stored assignment and track dependency, not a changed current selection.
  // Timestamp is a receipt freshness guard, never legal/rights evidence.
  if(!exact(rights,RIGHTS_KEYS)||!matches(rights,assignment,ASSIGNMENT_KEYS)||
     !positive(rights.decisionRevision)||!stamp(rights.observedAt)||
     rights.observedAt<requestReceivedAt||rights.observedAt>now||typeof rights.allowed!=='boolean')
    return unavailable('unavailable');
  if(!rights.allowed)return unavailable('rights-withheld');
  const safe=Object.freeze(Object.fromEntries(ASSIGNMENT_KEYS.map(k=>[k,assignment[k]])));
  return Object.freeze({capability:true,assignment:safe,reason:null,
    preference:Object.freeze(resolveOpeningMusicPreference(true,ownerChoice))});
}

// Exact #242 owns preference and one deliberate-Open automatic intent rules.
// The return is only a technical intent; it never loads or plays any media.
export function evaluateAssignedOpeningMusicIntent(input,intent,userActivated,attempted){
  const resolved=resolveInvitationMusicAssignment(input);
  const outcome=evaluateOpeningMusicIntent(resolved.capability,resolved.capability?input.ownerChoice:undefined,intent,userActivated,attempted);
  return Object.freeze({...outcome,preference:Object.freeze(outcome.preference),
    assignment:outcome.requestOnOpen?resolved.assignment:null,assignmentReason:resolved.reason});
}
