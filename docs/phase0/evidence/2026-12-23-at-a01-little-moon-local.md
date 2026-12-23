# AT-A01 · Little Moon category wording

The exact prior app `25d8763` returned the approved Baby shower category for Little Moon, but its editor heading was only “Little Moon.” The stricter native browser test failed at that heading after the rest of the journey could run. The editor now shows “Little Moon · Baby shower” using the existing category. It preserves the generic optional names field rather than imposing parent, child or host roles. No invitation schema, event data, guest renderer, sharing policy or payment behavior changes.

Independent integration: 42-page Astro build and 2/2 local native Chromium tests passed. Little Moon and Nam Mane kept event details and reopened a hidden note without publishing it, then explicitly republished the note at the same signed-out URL. No RSVP/attendance form, durable demo wish, provider traffic or hosted work. Nam Mane and Naadu keep their existing wording. The exact scope is a Baby shower/housewarming slice, not all categories or full AT-A01 closure.

```sh
node_modules/.bin/astro build
REQUIRE_CATEGORY_CONTEXT=1 node --test --test-concurrency=1 \
  tests/at-a01-little-moon-native.probe.mjs tests/at-a01-nam-mane-native.probe.mjs
```
