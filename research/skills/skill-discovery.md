# Design skill discovery

Checked 2026-11-30. The exact installation snapshot is in skills-lock.json. The six upstream repositories identify their maintainers. The optional binaries, hook and shell paths deserve a separate code review before execution.

- [Anthropic](https://github.com/anthropics/skills) publishes the first-party Frontend Design and Webapp Testing files.
- [Leonxlnx](https://github.com/Leonxlnx/taste-skill) publishes Taste Skill. Installed version 2.5.1 declares a Claude post-write hook and Node workflow scripts. The earlier installer flagged its Gen assessment Critical Risk. The build phase did not execute those scripts.
- [NextLevelBuilder](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) maintains a broad UI reference dataset with optional Python search.
- [pbakaus](https://github.com/pbakaus/impeccable) provides refinement commands, optional hooks and a separately downloaded detector engine. The earlier install disabled hooks and no engine ran for the build.
- [Emil Kowalski](https://github.com/emilkowalski/skills) provides scoped motion, gesture, performance and visual review guidance.
- [Vercel](https://github.com/vercel-labs/agent-skills) provides Web Design Guidelines with a pinned local summary of its current upstream rules.

Additional candidates include official GSAP and Rive material, native CSS/SVG/WAAPI, the built-in ImageGen and Playwright. Official documentation is the initial source for the installed Astro build, motion and testing platforms.
