# Bengaluru in Bloom · Motion review

The owner asked to restore the original Garden Gates opening, the light around the glasshouse and the letter rising through the arch. Keep the single daylight painting and three photos in their current places. The previous [phone](before/cut-320.jpg) and [desktop](before/cut-1920.jpg) captures show a horizontal edge under the open gates.

## Art brief

An original pink trumpet tree sprig in the botanical print style of the garden. A narrow curved stem enters from the top left, carrying finely etched leaves, buds and a few hanging pink blossoms. Isolate the sprig on transparency. It should frame the outer edge of the programme and move as the guest scrolls, leaving the centre open for readable text. Use the warm low sunlight, carmine, ivory, leaf green and brass of the daylight painting.

## Browser review on 13 December 2026

The [desktop recording](walkthrough.mp4) begins with a click on the seal. The [phone recording](phone.mp4) scrolls into the arch, reverses to the gates, then continues through the events to the closing card. Both were recorded in local Chrome using fictional data. The phone recording uses a 390 × 844 viewport and synthetic scrolling.

The [approved Garden Gates studies](../encore/README.md) set the positions of the branches, title, seal and glasshouse. The new entrance keeps this framing. The morning scene and the bench are part of the [same painting](../continuous/README.md). The couple's photos remain in the postcard, programme and farewell.

| Width | Cover and reveal | Morning | Programme | Closing |
| --- | --- | --- | --- | --- |
| 320 | [Cover](renders/cover-320.jpg) · [Swing](renders/swing-320.jpg) · [Arch](renders/arch-320.jpg) | [Dawn](renders/dawn-320.jpg) · [Story](renders/story-320.jpg) | [Programme](renders/programme-320.jpg) · [Events](renders/events-320.jpg) | [Closing](renders/closing-320.jpg) |
| 360 | [Cover](renders/cover-360.jpg) · [Arch](renders/arch-360.jpg) | [Dawn](renders/dawn-360.jpg) · [Story](renders/story-360.jpg) | [Programme](renders/programme-360.jpg) · [Events](renders/events-360.jpg) | [Closing](renders/closing-360.jpg) |
| 390 | [Cover](renders/cover-390.jpg) · [Swing](renders/swing-390.jpg) · [Arch](renders/arch-390.jpg) | [Dawn](renders/dawn-390.jpg) · [Story](renders/story-390.jpg) | [Programme](renders/programme-390.jpg) · [Events](renders/events-390.jpg) | [Closing](renders/closing-390.jpg) |
| 768 | [Cover](renders/cover-768.jpg) · [Arch](renders/arch-768.jpg) | [Dawn](renders/dawn-768.jpg) · [Story](renders/story-768.jpg) | [Programme](renders/programme-768.jpg) · [Events](renders/events-768.jpg) | [Closing](renders/closing-768.jpg) |
| 1440 | [Cover](renders/cover-1440.jpg) · [Swing](renders/swing-1440.jpg) · [Arch](renders/arch-1440.jpg) | [Dawn](renders/dawn-1440.jpg) · [Story](renders/story-1440.jpg) | [Programme](renders/programme-1440.jpg) · [Events](renders/events-1440.jpg) | [Closing](renders/closing-1440.jpg) |
| 1920 | [Cover](renders/cover-1920.jpg) · [Swing](renders/swing-1920.jpg) · [Arch](renders/arch-1920.jpg) | [Dawn](renders/dawn-1920.jpg) · [Story](renders/story-1920.jpg) | [Programme](renders/programme-1920.jpg) · [Events](renders/events-1920.jpg) | [Closing](renders/closing-1920.jpg) |

A separate visual review of still frames at 320, 390, 768, 1440 and 1920px confirmed the gate symmetry, the continuous handoff to daylight, the portrait framing and legibility of the programme and closing. The reviewer noticed that the music control met the decorative lotus at 320px. The flourish now sits further inside the card.

The Impeccable [source scan](source.json) returned no findings. The [phone](renders/audit-390.json) and [desktop](renders/audit-1440.json) render scans prompted a change to keep event names and times at full contrast while they move. The remaining flags reflect the wedding caption, the wax seal and its highlight, the original SVG gate and event drawings, the lit glasshouse and the lines representing reflections on the water. Those details follow the approved illustration style.

## Behaviour

The scroll position drives the seal, ironwork, reflected light, arch, letter and later illustrations in either direction. Wheel input is eased only on the animated layers. Scrolling, touch and keyboard input can interrupt the automatic opening. The handwritten lines finish drawing even when the guest stops scrolling. Escape finishes an active opening. Turning on reduced motion while the gates are moving immediately reveals the letter. The text, event links and calendar downloads also work with scripting disabled.

The test files and review captures live outside the invitation's public assets. Physical phone testing and host, language and artwork approval are still pending for any customer release.

## Verification

The focused Chrome run passed 56 Playwright tests. The invitation cases include opening with Space, going back with Shift+Tab, forward and reverse scroll, switching motion preferences during playback, skipping to the programme, photo navigation, an accessibility scan and script-free calendar downloads. A separate Firefox 160 check at 320 × 568 and 1920 × 963 observed the arch open at 59% travel, the daylight letter at the end, the closed gate on return and focus on the details after activating the seal.

On 13 December 2026 one local Chrome run on the development URL sampled successive requestAnimationFrame timestamps from the seal click to the details receiving focus. The 390 × 844 viewport recorded 119 intervals and the 1920 × 963 viewport recorded 109. Median intervals were 17 ms for both, with 95th percentiles of 17 ms and 33 ms respectively. There were no sampled gaps over 50 ms. These are observations of this desktop browser session and do not measure frame presentation on guests' phones.
