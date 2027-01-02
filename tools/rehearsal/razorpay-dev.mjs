import {annualTest} from '../../workers/application/annual-razorpay-test.mjs';
// Use only the real Razorpay TEST API. No production bindings or fallback gateway.
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createLocalMount,fixtureEmail,loopbackOrigin} from './razorpay-standard-checkout-local-mount.mjs';
import {checkTestAccount} from './razorpay-account-check.mjs';

const env=process.env;
const annual=process.argv.includes('--annual');
const amount=annual?String(annualTest.amountPaisa):env.PAYMENT_PRICE_PAISA;
const days=env.RAZORPAY_TEST_HOSTING_DAYS;
if(!/^[1-9]\d{2,8}$/.test(amount)||Number(amount)>100000000||
   (!annual&&(!/^[1-9]\d{0,4}$/.test(days)||Number(days)>36500))||
   !env.LOCAL_TEST_OWNER_PASSWORD||env.LOCAL_TEST_OWNER_PASSWORD.length<12){
 console.error('Set the price in paise (minimum 100), test hosting days and a separate local owner password in .env.');
 process.exit(1);
}
const status=await checkTestAccount(env);
if(status!==200){console.error('Razorpay Test account check failed',status);process.exit(1);}
const inputs={
 PAYMENT_PRICE_PAISA:amount,
 RAZORPAY_TEST_KEY_ID:env.RAZORPAY_KEY_ID,RAZORPAY_TEST_KEY_SECRET:env.RAZORPAY_KEY_SECRET,
 RAZORPAY_TEST_MERCHANT_REF:createHash('sha256').update(env.RAZORPAY_KEY_ID).digest('hex'),
 TEST_HOSTING_OFFER:JSON.stringify(annual?{key:annualTest.key}:{version:'test-local',days:Number(days)}),
 RAZORPAY_TEST_OFFER_KEY:annual?annualTest.key:'test-local.'+days+'.INR.'+amount,
};
try{
 const mount=await createLocalMount({inputs,password:env.LOCAL_TEST_OWNER_PASSWORD,
  dist:fileURLToPath(new URL('../../dist/',import.meta.url)),fetchImpl:globalThis.fetch,loopback:true,listen:true});
 console.log('Razorpay Test Mode ready',loopbackOrigin+'/app/',fixtureEmail);
 const stop=async()=>{await mount.dispose();process.exit(0);};
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
}catch{console.error('Could not start local checkout. Confirm the build is current and port 8789 is free.');process.exitCode=1;}
