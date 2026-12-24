# Save-the-Date stories 08–15: original visual concept review

**Stage:** original storyboard studies only. No public catalogue, renderer registry, pricing, payment, guest data, audio, publishing, or domain change. The seven previously existing standalone designs are separate; this adds eight concept directions toward the owner target of fifteen, not eight completed products. The selected style and final artwork must be independently reviewed and approved before integrating customer editors and a version-pinned publication path.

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

Artwork is authored directly in original SVG. No external fonts, image requests, audio, tracking, remote dependencies or borrowed animation clips. Names and date are fictional (Asha & Kiran, 24 April 2027). The original design directions are not final commissioned graphics; the vector style is intentional for a low-bandwidth storyboard review. The user can assess which directions deserve final art. Existing approved invitation designs are untouched.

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

