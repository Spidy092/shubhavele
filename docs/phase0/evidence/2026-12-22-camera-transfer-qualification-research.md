# Camera transfer qualification: document research, not compatibility

Checked **22 December 2026**. [Shubhavele review source](https://github.com/Spidy092/shubhavele/commit/c975e8ea380c61625f6285609619cbdb0d2f59b4) and
[Phase 6 pilot checklist](2026-12-22-phase6-private-pilot-checklist.md).
These two firmware examples are research references, not the owner's hardware,
an approved gateway, an installed dependency or a field trial.

## Native camera transfer

| Exact reference | Documented transport and completion indication |
|---|---|
| **Sony α7 IV (ILCE-7M4), v6.02** | Sony's [India firmware page](https://www.sony.co.in/electronics/support/e-mount-body-ilce-7-series/ilce-7m4/software/00280504) identifies v6.02. The [FTP setup guide](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657890.html) documents FTP and explicit FTPS (FTPES), root-certificate verification and no active FTP mode. SSH SFTP or a user-configurable HTTPS/S3 upload is not documented in that transfer guide. The [v6.00+ playback status](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657886.html) distinguishes in-progress, complete and failed per image; [results](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657883.html) report success/failure counts by slot. Sony says [a reconnect may cause a suffixed filename](https://helpguide.sony.net/di/ftp_2110/v1/en/contents/TP1000657887.html). These are camera-to-server observations, not independent confirmation of an accepted original. |
| **Canon EOS R5 Mark II, v1.3.2** | [Canon India lists v1.3.2](https://in.canon/en/support/0401187102); its [Advanced User Guide applies from v1.3.0](https://cam.start.canon/en/C017/manual/html/index.html). The [image-transfer chapter](https://cam.start.canon/en/C017/manual/html/UG-06_Network_0060.html) documents FTP, FTPS using a root certificate, and SFTP over SSH. It documents transfer history/failed and unsent filters, optional post-transfer protection and checking the destination folder. It notes rename on some resends, and no auto retry after cancelling transfer or powering off. No programmatic source-completion receipt or arbitrary native HTTPS/S3 push is documented in that workflow. [image.canon](https://cam.start.canon/en/C017/manual/html/UG-06_Network_0080.html) is a separate vendor destination, not evidence of direct R2 capability. |

Both document **FTPS**, a common candidate rather than clear FTP or Canon's
separate SSH SFTP option. Sony explicitly documents FTPES; confirm Canon's
actual negotiation and certificate chain before equating the two. For the native transfer workflows
documented above, an **explicitly approved receiver/gateway** would terminate the
camera's supported file-transfer protocol and perform a separate authorized
HTTPS upload. It might be a laptop or a separately managed gateway; neither
configuration is qualified. An FTP host/port cannot be changed to the R2 URL
and assumed to work, and a camera must not receive long-lived bucket credentials.
Keep the current manual completed-file path as the previous recommendation;
actual camera/firmware/OS, pairing, certificate and event scope remain open.

## R2 and Queues are separate from intake

- [Cloudflare R2 S3 compatibility](https://developers.cloudflare.com/r2/api/s3/api/)
  documents an HTTPS S3 endpoint and partial AWS feature compatibility, not an
  FTP/FTPS/SFTP endpoint. [Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
  are operation/object/expiry-scoped HTTPS capabilities, not proof of a
  single use or receipt. The S3 API lists conditional object writes, but
  not bucket versioning. Use an app-controlled immutable destination version
  with independently checked byte size and SHA-256, not a stage upload or
  [multipart ETag](https://developers.cloudflare.com/r2/objects/upload-objects/)
  as proof of an original. These are design constraints; no account was checked.
- [Cloudflare queue limits](https://developers.cloudflare.com/queues/platform/limits/)
  list 128 KB per message including internal metadata, 100 messages maximum
  per consumer batch, 5,000 messages/sec per queue, 25 GB backlog, 15 minutes
  consumer wall time, fixed 24-hour Free retention and up to 14 days configurable
  on Paid. [Delivery](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
  is at least once, and [order](https://developers.cloudflare.com/queues/reference/how-queues-works/)
  is not guaranteed. Carry scoped references/metadata, not image bytes; keep
  independent, durable reconciliation for duplicate, delayed or expired messages.
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
  list 128 MB per isolate, HTTP CPU of 10 ms on Free and 30 s default on Paid
  (up to 5 minutes on Paid). Queue consumers have a separate wall limit noted
  above; confirm effective CPU and account configuration before budgeting.
  Vendor limits are not measured studio processing throughput.

## Non-biometric local adapter candidate and acceptance gap

**Candidate only:** [pyftpdlib 2.2.0](https://pypi.org/project/pyftpdlib/2.2.0/)
(released 7 February 2026). The [pinned MIT licence](https://github.com/giampaolo/pyftpdlib/blob/release-2.2.0/LICENSE)
allows reuse/distribution including commercial use if applicable copies or
substantial portions retain the copyright and permission notices; it is
without warranty. [FTPS support](https://pyftpdlib.readthedocs.io/en/latest/tutorial.html#ftps-ftp-over-tls-ssl-server)
requires a separate PyOpenSSL dependency, whose [upstream licence](https://github.com/pyca/pyopenssl/blob/main/LICENSE)
is Apache-2.0. Before adoption qualify the exact build, dependency chain and
its notices separately under [DEV-28](../tickets/DEV-28.md); this does not license
a vendor SDK, camera firmware, images, models or data. The candidate is FTP/FTPS,
not an SFTP implementation.

**Concrete gap:** the [pinned receive path](https://github.com/giampaolo/pyftpdlib/blob/release-2.2.0/pyftpdlib/handlers/ftp/data.py)
uses data-channel close for receiving completion, closes the file, replies at
transport level and then calls a [success or incomplete hook](https://pyftpdlib.readthedocs.io/en/latest/api.html#pyftpdlib.handlers.FTPHandler.on_file_received).
A received callback has a file path, not a producer-issued source/version ID,
the expected original bytes, verified event grant, durable local handoff, or R2
receipt. Inference: preserve a receiver signal as **transport arrived** until
the authorized controller separately establishes those local intake conditions.
Do not map it directly to journal completion or cloud verification.

**Next acceptance**, without a listening service: give a fixture adapter one
explicitly selected ready handle and another ordinary interrupted transfer.
Record the authorized source/version and independent expected byte facts for
the completed handle. Assert only the completed handle enters the correct
scoped journal as pending; interruption/unknown remains recoverable with no
accepted original. Reopen, retry the same exact completed handle, then compare
the independently read destination. A repeated or renamed transport attempt
must not overwrite an earlier accepted source; no cloud confirmation without
separate matching original-version evidence. A synthetic contract test need not install the candidate, provision network
access, or access a device; it cannot establish dependency clearance.

**Existing local evidence rerun:** Node 24, six tests passed, no skips:
```sh
node --test studio-source/capture/tests/{completed-folder-drop,interrupted-candidate,out-of-order-transfer-replay}.test.mjs
```
These cases cover explicit synthetic files/handles, interruption and replay,
not pyftpdlib, device completion, TLS interoperability, object-store service,
or any field scenario. No adapter package or camera firmware was downloaded,
installed or executed. No account binding, listener or media processing was
enabled.
