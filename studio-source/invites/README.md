# Stationery desk

Part of the private photographer workspace, not the Shubhavele customer catalogue. The host calls `mountInvites(root, ctx)` and loads `invites.css`. Each project has an independent working draft per edition. Project names, date and venue seed the first draft; photos are not added without an explicit selection. No account or hosted storage is implied by this browser implementation.

| Edition | Guest experience | Downloadable files |
| --- | --- | --- |
| Lantern Courtyard | Tapped opening lights the lamps in a drawn courtyard | Offline HTML, JPG or PNG front, PDF |
| Blue Post | Opening a letter shows a flying paper-post bird | Offline HTML, JPG or PNG front, PDF |
| Jasmine Imprint | Still botanical card with optional portrait | JPG or PNG front, PDF |

The desk edits names, event date/time, venue, a note and an ordered programme. A portrait can come from an upload or the current project's couple-approved images. The guest file makes all logistics readable without opening the animation, honours reduced motion, and has no external requests. It is a downloadable file, not a URL. JPEG/PNG/WebP inputs are resized locally and their source metadata is not exported as part of the photo.

The 1500×2100 JPG and PNG are sharing copies of the single card front, captured from the open draft when you click download. Neither includes the PDF enclosures or certifies a print profile. The **RGB 5×7 inch PDF** embeds 300 ppi page images and adds optional guest enclosures for the programme/long details. The artwork has no bleed, CMYK profile, selectable PDF text, or guarantee of print-lab acceptance. A commercial run should be proofed with the chosen printer.

## Offline verification

Requires Python with Playwright, PyMuPDF and Pillow, and a working Chromium executable. No web service or production account required. From the build root:

```sh
node --check invites/index.js
CHROME_BIN=/path/to/chromium python invites/qa_invites.py --out /tmp/photo-studio-stationery-evidence
```

The test serves synthetic data over loopback; it opens real downloaded PNG, PDF and standalone HTML files. It decodes real RGB JPEG and PNG front files, compares the JPG to PNG artwork, and verifies duplicate-name portrait disambiguation, sample-pixel embedding, enclosures, programme order, reduced motion, saved drafts and four viewport widths. A 5×7 RGB proof and mobile-width Chromium are not physical print, Safari or device certification.
