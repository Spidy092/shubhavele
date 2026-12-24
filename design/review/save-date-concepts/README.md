# Save-the-Date stories 08–15: original visual concept review

**Stage:** original storyboard studies only. No public catalogue, renderer registry, pricing, payment, guest data, audio, publishing, or domain change. The seven previously existing standalone designs are separate; this adds eight concept directions toward the owner target of fifteen, not eight completed public products. The selected style and final artwork must be independently reviewed and approved before integrating customer editors and a version-pinned publication path.

## Storyboard and motion

| Study | Beginning → guest action → final scene | Artwork approach |
|---|---|---|
| 08 Hampi at First Light | Soft sunrise framed by a fictional sandstone pavilion → welcome the sunrise → rising sun lights a stone date inscription | Sandstone, landscape silhouettes, radial sunrise and carved-tone plaque |
| 09 Lacquer & Laughter | Two handcrafted-looking wooden spinning tops on a bench → spin → wobble settles over the date | Red, gold, turquoise, wood grain and painted rings |
| 10 Silk Shuttle | Gold warp threads over a berry-toned loom → pass the shuttle → cloth unfolds | Woven pattern, deep berry and gold, decorative but fictional cloth |
| 11 Coffee Dawn | Morning veranda and fictional hill-estate panorama → let the steam rise → warm shared announcement | Metal tumblers, leaves, curving steam, misty hills |
| 12 Courtyard Kites | Two kites over a fictional town roof → lift kites → banner unrolls | Peach sky, coral and turquoise kites, parapet motifs |
| 13 Puppet Prologue | Velvet curtain closed → open curtain → fictional wooden characters appear and nod | Original non-religious miniature stage, curtain and wooden figures |
| 14 Ink Imprint | Paper waiting under a hand press → press date → platen stamps and sheet slides forward | Dark metal, brass details and warm cream paper |
| 15 Cascade Whisper | Layered cliffs and fictional twin streams, mist → clear the mist → water flows and date emerges | Muted green strata, luminous flowing strands and ripples |

## Research and rights

Reviewed cultural inspiration from official UNESCO and Karnataka cultural/tourism resources on 2026-12-24:
- [UNESCO Group of Monuments at Hampi](https://whc.unesco.org/en/list/241/) — heritage landscape and architectural context, not an exact reproduction of a specific monument; the fictional pavilion is not presented as sacred or historical documentation.
- [Karnataka Tourism: Channapatna toys](https://karnatakatourism.org/en/experiences/channapatna-toys/) — lacquered wooden craft inspiration, no claim of authentic product origin or certification.
- [Karnataka Silk Industries Corporation](https://www.ksicsilk.com/Home/About) — silk craft inspiration, no certified silk/GI product claim.
- [Karnataka Tourism: Kodagu](https://karnatakatourism.org/en/experiences/kodagu-experience/) — coffee landscape inspiration; fictional panorama, not a real estate photograph.
- [Karnataka Tourism: Gombe Aata](https://karnatakatourism.org/en/experiences/gombe-aata/) — puppet performance context; fictional neutral characters, not appropriated sacred artwork or music.
- [Karnataka Tourism: Shivanasamudra](https://karnatakatourism.org/en/experiences/shivanasamudra-waterfalls/) — cascade inspiration; the illustrated setting is fictional rather than a geographical depiction.

Reference product behaviors: [Paperless Post](https://www.paperlesspost.com/cards/category/save-the-dates) and [Canva](https://www.canva.com/create/save-the-date-cards/) demonstrate the importance of recognizable design selection and personalizable details. These new studies focus on our own story-specific guest interactions; no competitor scene, source, recording or artwork was copied, and superiority is not claimed without independent comparison.

Artwork is authored directly in original SVG. No remote fonts, image requests, audio, tracking, remote dependencies or borrowed animation clips. Names and date are fictional (Asha & Kiran, 24 April 2027). The original design directions are not final commissioned graphics; the vector style is intentional for a low-bandwidth storyboard review. The user can assess which directions deserve final art. Existing approved invitation designs are untouched.

## Actual browser evidence

```sh
STD_CONCEPT_CAPTURE_DIR=/tmp/shv-save-date-captures \
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chromium \
node --test design/review/save-date-concepts/verify.mjs
```

Independent approval still pending. Author ran actual Chromium locally: **2/2 native tests, 0 skipped**, 11.73 seconds. Each story has separate, finite gesture animation with unique keyframe name and no autoplay; replay, keyboard activation, skip focus and reduced-motion settle tested; all eight have date text present without JS. At 320, 360, 390, 768, 1440px, there is no horizontal overflow and controls reach 44px. No remote requests. Author visually inspected actual output, corrected foreground overlap on kites, tightened puppet text, and improved animated cascade strand movement before final rerun. The screenshot contact sheet collects actual 390px viewport stage captures; desktop capture is a resized full-page browser screenshot, not a speculative mockup. These are not device, print or published-page acceptance tests.

- [Review the rendered storyboard source](./index.html) (open locally)
- [Eight mobile artwork captures](./mobile-contact-sheet.webp)
- [Desktop review board](./desktop.webp)

## Before actual product release

Independent reviewer should assess art, cultural sensitivity, text contrast/readability and intentional motion against UX-01, and compare against actual original and competitor products rather than deeming concept artwork final. After approval, wire structured editable text, optional details, validated date/locale, exact saved/revision semantics, real renderer registry, shared preview/persistence, and published invitation bytes; then run actual editor-to-guest acceptance including disabled/reduced-motion/no-JavaScript states. Do not replace existing artwork or enable payment/hosting on these review files.


## Independent visual refinement and actual editable comparison

The visual reviewer identified gesture discoverability, small date text, and discontinuous first/final poses. This correction makes each illustration directly tappable as well as preserving the keyboard-accessible action button and skip. The date is at least 13px at the tested mobile widths; Puppet Prologue has an enlarged stage inscription plaque, and long names that cannot be fitted legibly use a larger art date with complete names and location outside the illustration. The frames now have story-specific resting poses: sunrise below the horizon, tops separated, loom panel folded, steam absent, kites lowered and ribbon folded, closed curtains, paper tucked under the press, and mist-heavy cascade. Each scene animates from that resting pose to a persistent settled state; no generic autoplay, remote resource, or abrupt reset after the reveal. Replay repeats the intentional gesture.

The board now has a genuine local personalisation form: change names, date and location once and compare all eight unique scene compositions. Direct guest text is updated safely as text, validated and readable without JavaScript in the default sample; unsaved personal data never leaves the browser. This is not a saved account draft, final visual art approval, hosted publication, or charge. No blanket claim of global originality or superiority is made.

Existing Noto Sans Kannada WOFF2 is included locally to actually render culturally appropriate names offline (same existing PR51 font source, OFL-1.1; [licence included](./NotoSansKannada-LICENSE.txt)); no external font request. Existing art remains original SVG, silent. Short Kannada initials/names fit at least six of eight artwork layouts at 390px, and long names are preserved in full in details across all eight at 320/390 without overlap or horizontal overflow. Date legibility is checked. [Full long-name article](./long-hampi-article.webp) shows the readable guest text beneath the date-only artwork, not an omission of the couple's names.

Final actual native Chromium: **4/4 tests passed, zero skipped, 16.14 seconds**. In addition to the original responsiveness, replay, keyboard, reduced motion, and no-JS behavior, tests compare computed initial, mid-motion and final scene poses for all eight, including start continuity and post-settle persistence, tap the illustration directly, test short/long Kannada personalisation and verify scoped comparison-form axe has zero violations. [Refined mobile art](./mobile-contact-sheet.webp), [long-name artwork fallback](./long-kannada-contact-sheet.webp), [desktop editable review](./desktop.webp). Author captures were visually inspected; final creative acceptance still requires independent review. No public registration or new live route.
