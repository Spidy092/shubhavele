# Gallery contact sheet · local keyboard navigation

REQ-062 / DEV-12, exact private Gallery source checked on review commit `095fc1fa843de35d9ff2af37634dee0348711755`. In unchanged 320px Chromium, native ArrowDown changed the ceremony filter but lost focus. In a separate baseline, Enter moved from page 1 to page 2 and then lost the Next button, preventing repeated keyboard paging.

The private local contact sheet now restores focus to the native filter or paging control when it redraws after a focused action. At a pagination boundary, if that button becomes disabled, focus goes to the current page summary; Shift+Tab still reaches the active Previous button. The page also appears in the existing status region on ordinary pagination. The fix does not change couple picks, Studio grants, approval, or export rules.

`CHROMIUM_PATH=/tmp/chromium python3 studio-source/gallery/browser_test.py` passed the existing 320/393/1280px browser suite plus new native arrow and repeat Enter coverage over 51 synthetic proofs and three pages. `node --test studio-source/gallery/model.test.mjs` passed 7/7 and the JavaScript syntax check passed. Browser fixture only; no actual client media, hosted reviewer role, physical device or assistive-technology sign-off.
