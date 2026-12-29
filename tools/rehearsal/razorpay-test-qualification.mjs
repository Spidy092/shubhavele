// Rehearsal-only runner; not imported by a Worker or deployed.
// Never run provider requests, install dependencies, persist data, or print secrets.
import { spawnSync } from 'node:child_process';
import { dirname, resolve, delimiter } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { razorpayTestCheckoutQuote } from '../../workers/application/payments.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const fixturePaths = Object.freeze([
  'tests/razorpay-customer-route.workerd.test.mjs',
  'tests/razorpay-funded-initial-publication.workerd.test.mjs'
]);
const keys = Object.freeze([
  'APP_ENV', 'AUTH_LOCAL_DEV', 'APP_ORIGIN', 'PAYMENT_TEST_PROVIDER',
  'RAZORPAY_TEST_ENABLED', 'RAZORPAY_TEST_MERCHANT_REF', 'RAZORPAY_TEST_KEY_ID',
  'RAZORPAY_TEST_KEY_SECRET', 'PAYMENT_PRICE_PAISA', 'TEST_HOSTING_OFFER',
  'RAZORPAY_TEST_OFFER_KEY'
]);

// Process-local shape only. Uses the actual application's existing gate and
// quote parser, with a deliberately unusable transport. Never returns input
// values (including merchant reference, quote or error contents).
export function inspectOwnerInputShape(env) {
  const missing = keys.filter(k => typeof env?.[k] !== 'string' || !env[k]);
  if (missing.length) return { status: 'incomplete', missing, providerVerified: false };
  const fixture = Object.fromEntries(keys.map(k => [k, env[k]]));
  let valid = false;
  try {
    const noNetwork = () => { throw Error('Provider calls are forbidden in input-shape check'); };
    valid = Boolean(razorpayTestCheckoutQuote(fixture, { fetcher: noNetwork }));
  } catch {}
  return { status: valid ? 'shape-valid-only' : 'shape-invalid', missing: [], providerVerified: false };
}

// Build an allowlisted environment from scratch: never inherit provider keys,
// Cloudflare credentials, user HOME, proxy, NODE_OPTIONS or shell settings.
// Node, esbuild and workerd resolve their binaries from installed dependencies.
// This runner is not a system-level network sandbox; original suites contain
// their own explicit deny-egress service, synthetic provider and D1/R2 fixtures.
export function syntheticInvocation(executable = process.execPath) {
  return {
    executable,
    args: ['--test', ...fixturePaths],
    options: {
      cwd: root,
      env: { PATH: [dirname(executable), '/usr/bin', '/bin'].join(delimiter), LANG: 'C.UTF-8' },
      stdio: 'inherit',
      shell: false
    }
  };
}

export function main(args, env = process.env) {
  if (args.length === 1 && args[0] === '--check-input-shape') {
    const result = inspectOwnerInputShape(env);
    process.stdout.write(JSON.stringify(result) + '\n');
    return result.status === 'shape-valid-only' ? 0 : 1;
  }
  if (args.length !== 0) {
    process.stderr.write('Unknown mode. Use no arguments for synthetic tests, or --check-input-shape.\n');
    return 2;
  }
  const plan = syntheticInvocation();
  const result = spawnSync(plan.executable, plan.args, plan.options);
  if (result.error || result.signal || result.status === null) {
    process.stderr.write('Synthetic qualification could not complete. Install reviewed locked dependencies separately; no real provider action was attempted.\n');
    return 1;
  }
  return result.status;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
