# Public offer minor-unit display rehearsal — 2026-12-28

Base 9fef6caf9cfe1d1a9faea35e2222cf7cb8b7513b. Reservation #111 comment 8150113000. Separate exact paths; current 110/110 open draft path inventories clear. Existing projection source/test unchanged.

## Actual local regression
Node v24.24.0, baseline `Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paisa/100)` displays both accepted integers 9007199254740990 and 9007199254740991 as ₹9,00,71,99,25,47,409.90. The latter loses one paisa. Both are accepted by the existing projection contract. Candidate converts the safe integer to BigInt first, groups integer rupees and appends the exact two-digit remainder. Outputs end in .90 and .91 respectively; fictional 199901 displays ₹1,999.01. No price cap or rounding, no current actual price.

Exact candidate test bodies and existing projection module executed locally via in-memory data URL imports (import paths relocated only; initial import adapter quoting error corrected, no source/test change for that error): 2 pass, 0 fail, 0 skipped, 0 cancelled, 65.365 ms. Invalid inputs including zero, string, float, non-safe integer and absent value return null, never a zero price. Runnable command in checkout: `node --test tests/public-invitation-offer-minor-units.test.mjs`.

## Boundary
This is an isolated Node-only presentation helper, not a mounted catalogue/UI or actual price, publisher, permission, withdrawal, cache, checkout/tax/payment/route or deployment. Callers must first project an approved current snapshot; optional absent reference stays null. Future publisher must separately normalize an equal private reference to public null; this helper does not do that. No arbitrary cap, private read, settings mutation or external service. Browser/native hosted integration not run or claimed. Independent review pending.
