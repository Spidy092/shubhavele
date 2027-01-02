// Non-shipping disposable local reader. Only the already selected fixture
// offer ID is supplied by trusted server composition, never a request parameter.
// No authority, public route, producer, payment or application DB fallback.
import {createLocalPublicOfferJournalStore} from './public-invitation-offer-d1-journal.mjs';
import {publicInvitationOfferField} from '../../workers/application/public-invitation-offer-response.mjs';

const unavailable=()=>null;

/**
 * Read the latest exact local public journal row on a primary session and
 * pass its compact public projection through the existing #628 boundary.
 * The separate public binding must be established by local composition.
 * Object identity checks are defensive only, not proof of remote resource
 * identity or actual publishing authority. No writer is exposed here.
 */
export async function readLocalCurrentInvitationOfferPair(env,configuredOfferId){
 try{
  if(env?.APP_ENV!=='development'||env.AUTH_LOCAL_DEV!=='true'||env.TEST_PUBLIC_OFFER_JOURNAL_D1!=='enabled')return unavailable();
  const db=env.PUBLIC_OFFER_JOURNAL;
  // Do not let the existing journal's optional no-session compatibility path
  // serve this reader. A missing/failed primary read never has a cache fallback.
  if(!db||db===env.DB||typeof db.withSession!=='function')return unavailable();
  const store=createLocalPublicOfferJournalStore({APP_ENV:'development',AUTH_LOCAL_DEV:'true',TEST_PUBLIC_OFFER_JOURNAL_D1:'enabled',DB:db});
  if(!store)return unavailable();
  const current=await store.readCurrent(configuredOfferId);
  if(current.state!=='available'||current.offerId!==configuredOfferId)return unavailable();
  const {state,offerId,version,...terms}=current;
  const pointer={state:'published',offerId,version};
  const snapshot={contract:'public-invitation-offer/v1',...pointer,...terms};
  return {snapshotJSON:JSON.stringify(snapshot),currentPointerJSON:JSON.stringify(pointer)};
 }catch{return unavailable();}
}

// Preserve the exact independently verified local reader interface.
export async function readLocalCurrentInvitationOffer(env,configuredOfferId){
 const pair=await readLocalCurrentInvitationOfferPair(env,configuredOfferId);
 return publicInvitationOfferField(pair?.snapshotJSON,pair?.currentPointerJSON);
}
