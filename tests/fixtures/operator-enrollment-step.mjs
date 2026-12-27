// The real verifier consumes enrollment codes. Use the current step and let
// the clock advance before login so no test depends on a grace-window code.
export async function enrollmentStep(authenticator) {
  const periodMs = 30_000;
  const step = Math.floor(Date.now() / periodMs);
  const next = (step + 1) * periodMs;
  return {
    code: await authenticator.hotp(step),
    async waitForLogin() {
      while (Date.now() < next) {
        await new Promise(resolve => setTimeout(resolve, Math.max(1, next - Date.now())));
      }
    },
  };
}
