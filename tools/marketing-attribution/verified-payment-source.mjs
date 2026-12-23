// Read-only fixture adapter over the real 0003_payments.sql schema. A browser
// receipt, provider redirect or paid order alone does not prove this purchase.
import {DatabaseSync} from 'node:sqlite';
import {uuid,validRevision,epoch,tenantOK} from './providers.mjs';
export function openSandboxMarketingReceipts(applicationDb,resolvePrivateBinding) {
  if(typeof resolvePrivateBinding!=='function')throw new TypeError('Trusted binding required');
  const db=new DatabaseSync(applicationDb,{readOnly:true});
  const read=db.prepare(`SELECT o.paid_at AS paidAt FROM payment_orders o JOIN entitlements e ON e.order_id=o.id AND e.invitation_id=o.invitation_id
    WHERE o.id=? AND o.state='paid' AND o.provider='cashfree_sandbox' AND o.paid_at IS NOT NULL AND e.granted_at IS NOT NULL
    AND EXISTS (SELECT 1 FROM payment_captures c WHERE c.order_id=o.id AND c.amount_paisa=o.amount_paisa
      AND c.currency=o.currency AND c.verified_at IS NOT NULL)`);
  return {close:()=>db.close(),read(tenant,receipt) {
    if(!tenantOK(tenant)||!uuid(receipt))return undefined;
    // Binding is an immutable receipt created by trusted first-party code at
    // the time of payment, not by an eventual retry or later cookie opt-in.
    const b=resolvePrivateBinding(tenant,receipt);
    if(!b||b.tenant!==tenant||b.receipt!==receipt||!uuid(b.eventKey)||!uuid(b.consentRef)||!validRevision(b.consentRevision)||
       typeof b.orderId!=='string'||typeof b.noticeVersion!=='string'||!epoch(b.eventTime))return undefined;
    const r=read.get(b.orderId);
    if(!r||r.paidAt!==b.eventTime)return undefined;
    return {tenant,eventKey:b.eventKey,consentRef:b.consentRef,noticeVersion:b.noticeVersion,consentRevision:b.consentRevision,
      name:'purchase_confirmed',surface:'server_billing',eventTime:r.paidAt};
  }};
}
