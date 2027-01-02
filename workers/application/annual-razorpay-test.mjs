// Immutable Test contract. Changing price, calendar or start basis requires a new key.
export const annualTest=Object.freeze({
 key:'test-standard-v1.12m.IST.first-live.INR.199900',amountPaisa:199900,
 currency:'INR',months:12,calendar:'Asia/Kolkata',starts:'first-publication',days:null
});
export function annualTestEnabled(env){
 return env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&env.LOCAL_TEST_MOUNT==='true'&&
  env.APP_ORIGIN==='http://127.0.0.1:8789'&&env.TEAM_TEST_ONLY!=='true'&&
  env.TEST_HOSTING_SOLD_ORDER_CARRIER==='enabled'&&env.TEST_HOSTING_CALENDAR_FIXED_BRIDGE==='local-v1'&&
  env.TEST_HOSTING_CALENDAR_WITHDRAWAL==='local-v1'&&env.TEST_HOSTING_CALENDAR_FIRST_EMITTER==='local-v1'&&
  env.PAYMENT_TEST_PROVIDER==='razorpay'&&env.RAZORPAY_TEST_ENABLED==='true'&&
  env.RAZORPAY_TEST_OFFER_KEY===annualTest.key;
}
