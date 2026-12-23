# Desk: keyboard handoff of a newly created private review link

**Scope:** already authorized local photographer Desk only. Runtime and test
dependencies verified against review `cd30888af461e27484776c6db242e696068e1b5c`.

Reproduced at 390px: pressing Enter on **Create review pass** created a private
link, but the copy field did not receive keyboard focus. The Desk tried to
focus that field before the existing workspace lock ended. After the refresh
and unlock, the field now receives focus and its full URL is selected for
deliberate copying, unless focus has moved elsewhere. Refreshing studio access
still clears the visible link and does not rotate or reissue the grant.
Nothing reads the clipboard, writes to it, or sends the link automatically.

```sh
CHROME_BINARY=/tmp/chromium node studio-source/service/tests/desk-link-focus.browser.cjs
```

The check uses localhost Workerd and disposable D1, a synthetic verified
purchase and owner activation, and one gallery revision with metadata only.
It checks the private same-origin fragment, focused full selection, one
issued grant, clear-on-reconnect, zero proof records and no outbound requests.
No media, real purchase, hosted route, provider, credential or camera was
used. Hosted identity and routes, platform clipboard behavior, physical
devices and assistive technology still need the appropriate separate tests.
