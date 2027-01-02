// Disposable, explicitly composed local Customer app read adapter. Never a
// deployment entry. The actual application owns the existing catalogue response;
// this composition only supplies the fixed local fixture's read capability.
import {createApp} from '../../workers/application/index.mjs';
import {readLocalCurrentInvitationOfferPair} from './public-invitation-offer-current-read.mjs';

export function createLocalPublicOfferApp(configuredOfferId){
 return Object.freeze(createApp({readPublicInvitationOffer:env=>readLocalCurrentInvitationOfferPair(env,configuredOfferId)}));
}
