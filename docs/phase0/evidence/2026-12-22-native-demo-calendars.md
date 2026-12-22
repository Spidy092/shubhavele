# Native calendar downloads in three catalogue demos

With scripting disabled in the local Astro build, existing calendar links in Little Moon, Nam Mane, and Woodland Birthday pointed to three missing static files (404). This is an observable guest failure, not a new feature decision. The shared calendar route already supports designs with an explicit calendar flag. These three demos now opt in through the common validated schema. The guest markup, venue/dates and titles, gallery, art, motion, published customer renderer and editor eligibility did not change.

| Demo | Existing links | Guest display | Downloaded start |
| --- | ---: | --- | --- |
| Little Moon | 3 | 4 April 2027, 4:00 pm IST | 20270404T103000Z |
| Nam Mane | 2 | 21 March 2027, 11:00 am IST | 20270321T053000Z |
| Woodland Birthday | 3 | 7 March 2027, 3:00 pm IST | 20270307T093000Z |

Local Chromium ran the existing native date disclosure and saved each advertised `.ics` by keyboard (320 px) or touch (390 px), with scripts off. All three files served `text/calendar` and matched the exact fixture title, description, venue, and UTC conversion. No wedding suffix or invented end time; browser-downloaded bytes matched HTTP bytes. All four scoped Chromium tests passed, including controls for the existing Temple Doors, Midnight Groove, Bengaluru in Bloom, and Mallige Morning calendars. The three original guest tests failed before the fix (404).

Output: 27 → 30 top-level calendar files; 34 → 37 including specialized event feeds. All 34 existing files were byte-identical apart from individual build `DTSTAMP` fields. On a disposable build, the existing guest pages remained 200 while Little Moon with an explicit false flag and Nam Mane with the flag omitted correctly returned 404 for calendars; Woodland Birthday remained 200. The opt-out fixtures did not change the patch. Astro built 42 pages; no third-party requests were required.

This covers static catalogue demos only. Calendar application import, hosted verification, paid invitations, broader accessibility and physical-device sign-off were not tested. No deployment.
