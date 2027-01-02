# Customer website Test checkout

The site Worker owns only `/api/site-test/*` and `/i/test/*` on shubhavele.life. It calls the existing application through a service binding for session checks, saved invitations and authorized photo reads. Only verified owners can create orders. Never point the Test database or buckets at live application storage.

The Studio discovers the server offer on the apex site when the main checkout is disabled. The annual Test price is ₹1,999 inclusive of applicable tax. No money moves. Successful provider verification publishes the saved version and visible media. The first stored HTML upload determines the start of 12 calendar months in India time. A separate renewal order references the previous paid order. Its unique database key prevents another renewal of that same period. Renewal preserves the stored version, URL and remaining time. The website offers early renewal while active. Expired links return 404.

## Deployment

1. Run `node deploy/site-test/schema.mjs` to generate the initial SQL for a new empty dedicated Test database. The script selects creation statements from the existing schema. Do not apply it to an existing application database.
2. Run `node deploy/site-test/config.mjs DATABASE_UUID` to render a route-free Wrangler config to a private file. Confirm the service, Test database and bucket names, then dry-run before deployment. Use `--route` after the UUID only for activation.
3. Supply RAZORPAY_TEST_KEY_ID, RAZORPAY_TEST_KEY_SECRET and RAZORPAY_TEST_MERCHANT_REF via Worker secrets. The merchant reference is the SHA-256 hex digest of the Test key ID. Never change the reference on an existing ledger without a recovery plan.
4. Verify the offer, anonymous order denial, authenticated owner readback and Test Mode in the public Studio. Publish fictional details only. Check the guest URL in a signed-out browser, renew through another Test payment and confirm an unchanged URL and a later expiry. Removing the two routes disables this integration. Preserve the ledger and objects.

## Verification

The Worker regression uses an isolated Miniflare database, R2 and provider fixture. The Chromium regression intercepts the checkout SDK. Neither test establishes a hosted payment. Provider confirmation and guest-page readback on the target domain are required separately.

## Guest link management

Only a verified owner can download the QR or change a publication. Republish freezes the reviewed draft and replaces the guest copy under an R2 ETag condition. Taking the link offline blocks guest HTML and media. Restoring publishes the saved version at the original URL. The initial object remains the hosting clock. Test purchase and renewal history comes from the verified order chain. These controls do not grant live entitlements.

Check that a second browser with an older publication tag cannot overwrite a newer publication. Check that the guest URL and hosting expiry stay fixed across edits and restoration. The no-store guest response exposes the hosting end in the Expires header.

## Shared previews

The main application Worker reads SHARED_PREVIEW_POLICY from its Cloudflare environment. The matching non-secret configuration is in shared-preview-policy.json. Keep this binding on the application Worker when releasing changes. The public catalogue reports sharedPreviewsEnabled. Checkout and preview creation use separate services.

Each customer may issue three immutable one-hour previews. Each link permits the owner and up to three verified guest email addresses. Guest lists are independent. A blank list is owner-only. Expiry and withdrawal do not replenish the allowance. Test with fictitious content and accounts you control. No invitation email is sent automatically.

## Optional Test guest responses

For an existing site-test database, apply only responses.sql before deploying this Worker. The two new tables are independent of the main application. New empty Test databases include them via schema.mjs. Existing links start with both options off.

Open a live Test invitation in Studio and choose **Manage RSVP and guestbook**. Only the verified owner can enable a feature. Save settings, then reload the guest invitation to see its response link. Use sample details only. A verified guest can submit one reply and one message per invitation and update either from the same account. Attendance is private. Approval displays a consenting guest’s name and message to anyone with the link. Hiding a message removes it from public display. Editing a message returns it to review. The public page lists up to 100 recent approved messages.

Disabling a feature retains records and hides that feature. Taking the invitation offline or reaching expiry blocks the response page. This implementation covers invitation-level attendance and text messages. Household capacity, event-specific rosters, photo moderation and automated retention remain separate work.

For device recovery, save on the first device and open the same account on the second. Choose **Refresh saved drafts**. If a newer version exists, choose **Reload selected draft**. The editor retains its normal save and conflict checks.

Apply rsvp-options.sql after responses.sql on existing Test databases before deploying the optional question and deadline controls. Owners may set two optional short-text questions and a deadline in India time. A blank deadline leaves replies open while hosting and RSVP remain active. Edits replace the guest’s prior response. Previously submitted answers retain their original question wording until resubmission. Closing RSVP does not close the guestbook.
