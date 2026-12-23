# 22 December · Sealed in Gold: distinguish the venue from the date disclosure

[Round A Batch 4](../../../round-a-batch4-status.md) intentionally gives Sealed in Gold a separate Save the date disclosure without changing its palette or opening. The previous mixed scratch/scroll checks selected the first text matching “The Gilded Courtyard”. That is the venue copy inside the closed disclosure, not the visible level-2 venue heading naming the separate region. Both mixed failures were reproduced on the unchanged compiled route.

Native Chromium confirmed the UI contract at 320×568 without JavaScript and at 390×844 with reduced motion. The exact named venue region and directions are available independently. The closed disclosure excludes its duplicate venue copy from the accessibility tree; Enter reveals it, Space closes it, and focus stays on the native summary. Neither viewport overflowed. This is locator ambiguity, not a product behavior defect in the venue/disclosure path.

The regression now targets the exact level-2 heading inside the named venue region for Sealed in Gold only. It still checks actual scroll reveal, scratch, reduced motion and no-JavaScript content, and preserves the expectations for all other templates. Two dedicated tests exercise the native disclosure and independently reachable venue. No source template, opening, product assets, or deployment changed.

On the same compiled Astro route, all three affected mixed tests passed through their entire route lists after the selector correction; together with the two dedicated cases, serial native Chromium was 5/5 (1 minute). No physical, hosted, purchase or full-suite verification is implied.
