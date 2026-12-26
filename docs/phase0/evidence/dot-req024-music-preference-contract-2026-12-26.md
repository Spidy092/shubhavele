# REQ-024: opening music preference contract (isolated prerequisite)

Frozen source baseline: `298ccfe8e07d5ede3b8fe825956e3a0bfa22d6f6`. Owner clarification: [#111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8074073904); owner handoff [#111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8084526820); reserved paths [#111](https://github.com/Spidy092/shubhavele/issues/111#issuecomment-8084542091).

Parent refreshed to `04f34cd64beb39480da87b9559d0b073bfebaf94` after the outside #234 merge. Its exact three Studio paths and the new #240 paths were disjoint with the new contract/test/evidence paths; all three paths remained absent from the complete refreshed tree.

## Product contract (no playback or saved-setting behavior)

The owner chose default ON for deliberate guest Open; guest manual Play/Pause remains separate. This is a pure presentation/intent decision boundary, not a storage schema, rights decision, media operation, or proof of user activation.

- Only a supported template capability and absent (undefined) owner choice default ON; explicit boolean false remains OFF. Unsupported or unknown capability, malformed choice and invalid attempt state are distinguishable and produce no automatic intent.
- Only a caller-mapped explicit Open with verified activation, available ON preference and unused ephemeral attempt can produce one eligible intent. Timer, passive load, Skip/direct details, replay, other or malformed actions cannot produce automatic intent. A qualifying intent consumes its ephemeral automatic opportunity; rejection must not trigger another automatic attempt. The actual caller handles trusted gestures, attempt lifetime, real media availability, truthful manual controls and failure recovery.
- Model output never means a soundtrack exists, playback succeeded, permissions changed, or an owner setting was saved. It has no player/DOM/network/persistence dependency and is not mounted in any template. No fake guest-facing owner control is introduced.

## Source inventory and evidence boundary

Independent ordinary-public source inspection on exact baseline identified 19 shared explicit-opening renderers (Blush, Chandni, Classic Ivory, Emerald, Kalyanam, Little Moon, Lotus, Marigold, Mysuru, Naadu, Nam Mane, Peacock, Petal, Rajdwar, Royal Nikah, Sealed, Silk, Temple Doors, Woodland), six bespoke explicit-opening renderers (Bengaluru in Bloom, Deepa Muhurtham, Kankotri, Mallige, Midnight Groove, Thiruvathira), and four direct/visual-only designs (Panna, Cinematic, Deepotsav, Ivory). Opening intent is not equivalent to a timer/focus/animation, direct anchor, Skip, or manual controls. Four shared templates declare once-markup (Chandni, Classic Ivory, Kalyanam, Royal Nikah); this does not establish owner persistence or uniform guest behavior. All 29 sample manifests declare music capability; the Save-Date route is separately labelled silent. No assets or audio were obtained, decoded or played.

## Verification

Native Node v24.24.0 in isolated scratch, using the exact new module and test source only: `node --test tests/dot-invitation-music-preference.test.mjs` → seven groups passed, zero failures/skips. SHA-256:
- module `3c45c0921803ce39c24891ef18a83a86d420cb44305b789262a0668b77b6dfce`
- tests `83cec2239fbdca36f8bdb90810c540c90bf297da9434bc7a2e762127d306c94c`

Two independent peers approved the pure policy logic before native testing. Current-main full check/build and exact committed-source verification must be separately recorded by the designated independent build owner. No existing file, manifest, client/player, route, configuration, artwork, provider, authorization or live site changed by this prerequisite. No actual saved setting, playback, guest render, accessibility/physical-device acceptance or deployment verified; REQ-024 remains partial/open until the real supported product UI and render projection are verified.
