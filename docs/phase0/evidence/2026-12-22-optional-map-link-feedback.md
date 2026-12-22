# Optional invitation Map link feedback — 22 December 2026

Scoped local evidence for REQ-011 and REQ-020. The browser now checks the existing Worker rule for an optional absolute HTTPS Map link without embedded credentials, before autosave. It explains the error at the field and focuses it when Save is used; it does not send other draft changes while the link is invalid or fetch the entered URL. The Worker remains authoritative and the link can still be removed without removing the venue.

A synthetic browser fixture uses the real canonical normalizer. On the baseline, plain HTTP sent a rejected draft PUT without actionable field guidance. The fixture checks HTTP, credentials, malformed URLs, a corrected HTTPS link, optional removal, saved venue and 320 px layout. This does not add per-design manifests, provider maps, hosted access or public release acceptance.
