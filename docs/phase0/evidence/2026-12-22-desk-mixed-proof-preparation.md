# Desk mixed-file import · local review

This is the browser-preparation slice of [LP-25](../registers/scenarios.csv) in the existing private proof Desk. It does not close LIVE-13 or DEV-20. Against review `4250d319e3124a903c47dbfa3d41db4d6c301bf9` (the same Desk/browser blobs as the pinned rehearsal baseline), a corrupt synthetic PNG in front of a valid PNG aborted the batch and left **zero** saved proofs.

Now browser-only preparation errors are scoped to that file. Later valid files go to the deliberately selected gallery. Filenames and recovery advice are rendered as text, and the selected files remain available when any preparation failed. Staff can reselect a corrected copy; already confirmed proofs are not replaced. Changing the selection or gallery clears the issue list. If a gallery revision or proof write cannot be confirmed, the batch still stops rather than assuming later writes are safe.

The local Chromium/Workerd browser fixture proves the corrupt-first batch saves one private PNG and one revision containing only the valid item, with readable recovery at 320 and 393 px. It then confirms a later valid file is not submitted while the earlier proof readback remains unconfirmed. Authorization and storage schemas are unchanged; originals and local file paths are not uploaded.

The local journal's selected-source recovery and low-space preflight still require a trusted local controller. The Desk does not accept journal directories, grant device access, scan folders, or infer whether originals are available. The operator identity/path-grant and qualified-producer decisions remain open under LIVE-01/D20; selecting an original for an approved private preview is not a substitute for verified-original custody.
