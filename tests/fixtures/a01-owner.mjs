import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readAuthEmail} from '../../workers/application/auth-email.mjs';

export function localAuth() {
  return {
    AUTH_LOCAL_DEV:'true', AUTH_EMAIL_MODE:'capture',
    BETTER_AUTH_SECRET:randomBytes(32).toString('hex'),
    AUTH_EMAIL_OUTBOX_KEY:randomBytes(32).toString('hex')
  };
}

// The create-intent route checks the active Better Auth session in D1.
export async function signInOwner({app,db,auth,origin,context}) {
  const email='category-owner@example.invalid', password=randomBytes(24).toString('hex');
  const signup=await app.fetch(origin+'/api/auth/sign-up/email',{
    method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({name:'Category owner',email,password})
  });
  assert.equal(signup.status,200);
  await signup.body?.cancel();
  const mail=await readAuthEmail(auth,await db.prepare("SELECT * FROM auth_email_outbox WHERE purpose='verify'").first());
  assert.equal(mail.email,email);
  assert.equal(new URL(mail.url).origin,origin);
  const verified=await app.fetch(mail.url,{redirect:'manual'});
  assert.ok([302,303].includes(verified.status));
  await verified.body?.cancel();
  const login=await context.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email,password}});
  assert.equal(login.status(),200);
}
