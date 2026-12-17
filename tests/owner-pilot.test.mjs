import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canonicalPilotEmail, isPilotOwner, pilotOwner, pilotPausesRoute, senderIsPilotMailbox, verifiedPilotUser} from '../workers/application/owner-pilot.mjs';

test('requires one explicitly configured staging owner and a verified exact identity', () => {
  const env = {APP_ENV:'staging', AUTH_ACCESS_MODE:'owner-pilot', AUTH_PILOT_OWNER_EMAIL:' Owner@example.test '};
  assert.equal(pilotOwner(env),'owner@example.test');
  for (const patch of [{APP_ENV:'production'},{AUTH_ACCESS_MODE:'open'},{AUTH_PILOT_OWNER_EMAIL:''},{AUTH_PILOT_OWNER_EMAIL:'owner@example.test,other@example.test'}])
    assert.equal(pilotOwner({...env,...patch}),null);
  for (const invalid of ['a..b@example.test','owner@example','a@-example.test','owner\n@example.test',undefined])
    assert.equal(canonicalPilotEmail(invalid),null);
  assert.equal(isPilotOwner('owner@example.test','owner+tag@example.test'),false);
  assert.equal(verifiedPilotUser('owner@example.test',{email:'owner@example.test',emailVerified:false}),false);
  assert.equal(verifiedPilotUser('owner@example.test',{email:'Owner@Example.test',emailVerified:true}),true);
  assert.equal(senderIsPilotMailbox('verify@shubhavele.life'),true);
  assert.equal(senderIsPilotMailbox('verify@example.test'),false);
});

test('pauses sharing, checkout and publishing while retaining private editing paths', () => {
  for (const route of ['/api/webhooks/cashfree','/api/orders/example','/share-preview/example','/api/invitations/id/previews/id','/api/invitations/id/orders','/api/invitations/id/publish','/api/invitations/id/unpublish'])
    assert.equal(pilotPausesRoute(route),true,route);
  for (const route of ['/preview/id','/api/invitations','/api/invitations/id','/api/invitations/id/uploads/id','/api/auth/sign-in/email'])
    assert.equal(pilotPausesRoute(route),false,route);
});
