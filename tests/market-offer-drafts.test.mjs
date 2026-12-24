import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import catalog from '../tools/rehearsal/market-offer-drafts-2026-12-24.json' with {type:'json'};
import {marketPriceDraftCommand as command, validateMarketOfferDrafts as validate} from '../tools/rehearsal/market-offer-drafts.mjs';
import {createPriceAdminPreflight} from '../tools/rehearsal/price-admin-preflight.mjs';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const ids = ['fixture-market-editor', 'fixture-market-customer'];
  const book = createPriceAdminPreflight(db,{
    now: () => 100,
    verifySession: actor => actor === ids[0]
      ? {id:actor, kind:'platform-operator', mfaVerified:true, mfaUntil:200}
      : actor === ids[1] ? {id:actor, kind:'fixture-customer', verified:true} : null,
    readPolicy: product => ({
      product, policyId:'fixture-market-policy', currency:'INR', minimumPaisa:1,
      maximumPaisa:200000, quoteLifetimeMs:80, requireDistinctReviewer:true,
      enabled:true, validFrom:1, validUntil:200,
    }),
    authorize: request => {
      const {actor, action, product, reason, invitation} = request;
      if (!product.startsWith('fixture-market-') ||
          !(actor === ids[0] && ['read','create','edit'].includes(action) && invitation === null ||
            actor === ids[1] && action === 'quote' && invitation === 'fixture-market-invitation')) return null;
      return {grantId:'fixture-market-grant',actor,action,product,reason,invitation,validFrom:1,validUntil:200};
    },
  });
  return {book,editor:ids[0],buyer:ids[1]};
}

test('holds the 12 exact owner-approved prices and bases in integer paise', () => {
  assert.equal(validate(catalog), true);
  assert.deepEqual(catalog.offers.map(x=>[x.id,x.billingBasis,x.amountPaisa]), [
    ['printable-invitation','one-time',19900],['animated-save-the-date','one-time',29900],
    ['standard-invitation','one-time',79900],['premium-invitation','one-time',129900],
    ['signature-invitation','one-time',169900],['studio-trial','trial',0],
    ['studio-starter','monthly',49900],['studio-pro','monthly',99900],['studio-business','monthly',149900],
    ['event-photos-2000','per-event',44900],['event-photos-5000','per-event',79900],
    ['event-photos-10000','per-event',149900],
  ]);
});

test('holds the exact approved Studio tier labels and excludes the unapproved Growth name', () => {
  assert.deepEqual(catalog.offers.filter(x=>x.family==='studio').map(x=>[x.id,x.reviewLabel]), [
    ['studio-trial','Studio trial'],['studio-starter','Studio Starter'],
    ['studio-pro','Studio Pro'],['studio-business','Studio Business'],
  ]);
  assert.throws(()=>command(catalog,'studio-growth'),/unknown/i);
});

test('keeps approved caps exact and leaves unknown limits unset, never unlimited', () => {
  const caps = catalog.offers.map(x=>[x.storageBytes,x.photoCount,x.trialDays]);
  assert.deepEqual(caps,[
    ...Array(5).fill([null,null,null]),
    [1e9,100,7],[50e9,null,null],[100e9,null,null],[250e9,null,null],
    [null,2000,null],[null,5000,null],[null,10000,null],
  ]);
  for (const item of catalog.offers) {
    assert.deepEqual([item.hostingDays,item.guestAccessDays,item.retentionDays,item.seatCount],Array(4).fill(null));
  }
  assert.equal(catalog.taxTreatment,null);
});

test('refuses active/public/checkout state, explicit tax or runtime configuration', () => {
  for (const update of [
    {liveCheckout:true}, {publicDisplay:true}, {state:'active'}, {taxTreatment:'tax-included'},
    {cashfree:true}, {ownerDecision:{...catalog.ownerDecision,approvedOn:'2026-02-30'},
      catalogId:'market-offers-2026-02-30-r1'},
  ]) {
    assert.throws(()=>validate({...catalog,...update}),/catalogue/i);
  }
});

test('refuses duplicate IDs, invalid quantities, and invented zero-price paid offers', () => {
  assert.throws(()=>validate({...catalog,offers:[...catalog.offers,catalog.offers[0]]}),/identity/i);
  for (const change of [
    {amountPaisa:0},{amountPaisa:1.25},{amountPaisa:-1},{amountPaisa:Number.MAX_SAFE_INTEGER + 1},
    {storageBytes:-1},{storageBytes:Infinity},{storageBytes:'unlimited'},{photoCount:1.25},
    {storageBytes:undefined},{guestAccessDays:'30'},{trialDays:7},{billingBasis:'monthly'},
    {billingBasis:'trial'},{publish:true},
  ]) {
    assert.throws(()=>validate({...catalog,offers:[{...catalog.offers[0],...change}]}),TypeError);
  }
});

test('does not issue a payable draft command for the trial or for unknown offers', () => {
  assert.throws(()=>command(catalog,'studio-trial'),/not a payable price/);
  assert.throws(()=>command(catalog,'not-in-the-catalogue'),/unknown/i);
});

test('seeds the existing private authorized ledger as drafts only; replay is idempotent', t => {
  const {book,editor} = fixture(t);
  for (const offer of catalog.offers.filter(x=>x.billingBasis!=='trial')) {
    const request = command(catalog,offer.id);
    const {product,reason,operation} = request;
    assert.deepEqual(Object.keys(request),['product','reason','operation','version','amountPaisa']);
    const first = book.draft(editor,request);
    assert.equal(first.replayed,false);
    assert.equal(first.draft.state,'draft');
    assert.equal(first.draft.amountPaisa,offer.amountPaisa);
    assert.equal(book.draft(editor,request).replayed,true);
    const result = book.list(editor,{product,reason,operation});
    assert.equal(result.active,null);
    assert.equal(result.generation,0);
    assert.equal(result.versions.length,1);
  }
});

test('operator can edit the imported draft without changing reference or active price', t => {
  const {book,editor} = fixture(t);
  const request = command(catalog,'studio-pro');
  book.draft(editor,request);
  const {product,reason,version} = request;
  const edited = book.edit(editor,{product,reason,version,operation:'fixture-market-edit',
    expectedRevision:1,amountPaisa:105000}).draft;
  assert.equal(edited.amountPaisa,105000);
  assert.equal(edited.revision,2);
  assert.equal(edited.reviewDigest,null);
  assert.equal(command(catalog,'studio-pro').amountPaisa,99900);
  book.draft(editor,request);
  const {versions,active} = book.list(editor,{product,reason,operation:'fixture-market-read'});
  assert.equal(active,null);
  assert.equal(versions[0].amountPaisa,105000);
});

test('the fixture does not bypass authorization or allow quoting an imported draft', t => {
  const {book,editor,buyer} = fixture(t);
  const request = command(catalog,'event-photos-2000');
  assert.throws(()=>book.draft(buyer,request),/unavailable/);
  book.draft(editor,request);
  const {product,reason} = request;
  assert.throws(()=>book.quote(buyer,{product,reason,operation:'fixture-market-quote-op',
    invitation:'fixture-market-invitation',quoteRef:'fixture-market-quote'}),/price_unavailable/);
});
