# Verification · 20 December 2026

[Design and file summary](README.md) · [Comparison with the unmodified project](compatibility.md) · [Individual regression results](regression.csv)

For the current activation and scroll behaviour, see the [revised opening checks](record-opening/README.md). The figures below document the first implementation.

## Initial local checks

| Check | Result |
| --- | --- |
| `npm run check` | 191 files, zero errors, zero warnings, 91 hints |
| `npm run build` | 42 static pages, with the invitation and calendar generated |
| Oxlint 1.98.0 | No diagnostics across 12 files with 96 rules. Temporary install outside the project because the package has no lint script. The scope was the template directory, shared guest and calendar helpers, calendar route and new browser spec. |
| [Focused Playwright suite](../../../tests/midnight-groove.spec.ts) | All 51 passed, 17 each in local Chrome, Playwright Firefox and WebKit |
| `npm run test:customer` | 42 passed |
| `npm run test:customer:browser` | 29 customer themes × 5 viewports, all 145 combinations rendered without scripting |
| Wider Playwright suite | 174 passed, 68 failed, 10 opt-in screenshots skipped. All 68 failed on the clean build too. See the [case comparison](compatibility.md) for differences. |

The focused tests cover the New Year filter, catalogue return, keyboard activation, focus after opening, replay, skip during animation, history, refresh, touch rotation, no script, reduced motion and media failure. They exercise guest names, long text, missing venue, alternate language, reset, date ordering, overnight times, the offer, clean share URLs, audio and video playback, captions and countdown transitions. The accessibility scan includes the expanded editor. Native sharing and clipboard calls use test doubles so no message leaves the browser.

The fictional show opens on 31 December 2026 at 8 pm in Bengaluru and ends on 1 January 2027 at 1.30 am. The generated UTC times are `20261231T143000Z` and `20261231T200000Z`. A separate city edit changes the calendar location. Clearing the venue removes the location. The editor hides the old map if the location changes.

## Loading and media

One local Chrome load at 320 × 568 used the 506 px sleeve and the artist poster. No MP3 or MP4 request appeared in the resource list before interaction. A layout-shift observer recorded zero unexpected shift in that sample through 400 ms after fonts were ready. This observation covers only the local preview. It does not establish performance on a mobile network.

The small sleeve is about 80 kB. The audio is a 32-second MP3 at 96 kbps. The 12-second preview uses 960 × 640 H.264 and AAC with a separate two-cue WebVTT file. The [walkthrough](walkthrough.mp4) is a silent browser capture. Play the invitation itself to hear the music.

## Release checks still needed

- Check the first open, touch, audio handoff, caption controls, calendar download and share preview in WhatsApp on physical Android and iOS phones. Check safe areas, slow connections and a mid-range handset.
- Confirm host approval of the venue, dates, content, offer, admission terms and contact links. The current example has no map and uses a reserved email domain.
- Obtain founder approval of the direction, fluent review of the copy and final media and likeness clearance. Replace the fictional media and verify the captions and transcript with the host.
- Review the outstanding wider-suite failures. There has been no deployment or external publication.
