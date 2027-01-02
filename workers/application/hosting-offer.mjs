import {annualTest,annualTestEnabled} from './annual-razorpay-test.mjs';
import {validTestCaptureContext} from './site-test-context.mjs';
// Explicit synthetic offer only. The existing sandbox price remains authoritative.
export function hostingOffer(env, quote, teamTestContext) {
  if (env.TEST_HOSTING_OFFER === undefined) return null;
  const invalid = () => { throw Object.assign(new Error('Invalid TEST offer'), {status:503, code:'hosting_offer_unavailable'}); };
  const local=env.APP_ENV==='development'&&env.AUTH_LOCAL_DEV==='true'&&/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(env.APP_ORIGIN);
  if ((!local&&!validTestCaptureContext(env,teamTestContext))||!quote) invalid();
  let config;
  try { config = JSON.parse(env.TEST_HOSTING_OFFER); } catch { invalid(); }
  if(annualTestEnabled(env)||(validTestCaptureContext(env,teamTestContext)&&env.RAZORPAY_TEST_OFFER_KEY===annualTest.key)){
    if(config?.key!==annualTest.key||Object.keys(config).length!==1||
       quote.amountPaisa!==annualTest.amountPaisa||quote.currency!==annualTest.currency)invalid();
    return annualTest;
  }
  if (!config || typeof config.version !== 'string' || !/^test-[a-z0-9-]{1,48}$/.test(config.version) ||
      !Number.isInteger(config.days) || config.days < 1 || config.days > 36500 ||
      Object.keys(config).length !== 2) invalid();
  return {key:[config.version,config.days,quote.currency,quote.amountPaisa].join('.'),days:config.days};
}
