# Shubhavele design auditor setup

Verified 2026-11-30. Shubhavele’s project skill defines the workflow. Impeccable is the only automated design auditor enabled for this pass. Browser and design-tool work use the project’s ordinary permissions. Hooks remain disabled and no rules are suppressed. Existing skill files may be available for separate work.

| Tool | Checked installation, compatibility and license | Project decision |
|---|---|---|
| Impeccable | Official npm installer supports Codex, project scope and --no-hooks. Project release 4.12.0 resolves the checksum-pinned Linux engine 0.1.32. Built-in source scan needs no browser. Rendered scans require Chromium or a local CDP session. Apache-2.0. [Repo](https://github.com/pbakaus/impeccable) · [Install](https://impeccable.style/tutorials/getting-started/) | Primary. Project config keeps hooks disabled. Use manual raw scans and Playwright captures at matching viewports. |
| Taste Skill | Official skills CLI and optional upstream Codex symlink installer. Node 22+, Chrome/Edge/Chromium, optional FFmpeg and network for certain asset retrieval. Project copy 2.5.1 includes hook and automation guidance. MIT. [Repo](https://github.com/Leonxlnx/taste-skill) | Installed from prior work. Keep it outside this workflow. The earlier installer flagged the Gen assessment Critical Risk. No gate or asset scripts ran in this audit. |
| avoid-ai-design | Upstream recommends the skills CLI for Codex or copying the skill directory. Markdown guidance and optional zero-dependency Node 18+ scanner. MIT. Read the SKILL.md and scanner entry point. [Repo](https://github.com/funboy322/avoid-ai-design) · [Instructions](https://github.com/funboy322/avoid-ai-design/blob/main/SKILL.md) | Installed under .agents/skills/avoid-ai-design via the upstream skills CLI, scoped to Codex. Use it only as a reference or separate review. Its scanner, rewrite and optional hook stayed inactive. |
| OpenAI Frontend Skill | Official OpenAI article publishes its workflow and original Codex installation command. The GitHub target linked there now returns 404. The public article verifies design brief, image generation and browser checks guidance. Current distributable, license and executable dependency list could not be verified on the linked official path. [OpenAI guide](https://developers.openai.com/blog/designing-delightful-frontends-with-gpt-5-4) | Reference the official article. No unofficial mirror or stale archive installed. |

## Audit commands

Run the installed project launcher against sources and the built HTML. The current unfiltered source result and built result are in [review evidence](../../design/review/current/).

```sh
.agents/skills/impeccable/scripts/impeccable detect --no-config --json src
.agents/skills/impeccable/scripts/impeccable detect --no-config --json dist
.agents/skills/impeccable/scripts/impeccable detect --no-config --json --viewport 1440x900 http://127.0.0.1:4321/
.agents/skills/impeccable/scripts/impeccable detect --no-config --json --viewport 390x844 http://127.0.0.1:4321/
```

On this Ubuntu host, Impeccable’s direct Chromium URL launch exited with a sandbox initialization error. The rendered scan completed by attaching to an ordinary Playwright Chromium instance with a temporary loopback-only CDP port. The detector’s exit 2 identifies findings. Exit 1 is operational failure. Results remain evidence for review rather than automatic instructions to change CSS. See [Astryx evaluation](astryx-evaluation.md) for future product surfaces.

For a local Chromium instance started by Playwright with a dedicated loopback DevTools port, use the CDP alternative. Set the intended viewport in the browser before each call.

```sh
.agents/skills/impeccable/scripts/impeccable detect --no-config --json --cdp 9227 --target http://127.0.0.1:4321/
```
