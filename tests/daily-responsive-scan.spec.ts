/**
 * Daily responsive & duplicate-controls scan across all 14 templates at 360px and 390px.
 *
 * Standalone command (from repo root):
 *   npm run build && npx playwright test tests/daily-responsive-scan.spec.ts
 *
 * Checks exactly two classes per template at 360px & 390px:
 *   (a) horizontal overflow (via empirical-responsive-audit responsive-probe.mjs + post-open DOM check)
 *   (b) duplicate controls targeting #details alongside [data-open]
 *
 * Never fixes, deploys, or pushes. Exits 0 when clean.
 */
import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const PREVIEW_PORT = 4332;
const PREVIEW_ORIGIN = `http://127.0.0.1:${PREVIEW_PORT}`;
const PROBE_SCRIPT = path.resolve(
  '.agents/skills/empirical-responsive-audit/templates/responsive-probe.mjs',
);
const PROBE_OUT_DIR = path.join(os.tmpdir(), 'shubhavele-daily-responsive-scan');

const TEMPLATES = [
  'emerald-arch',
  'little-moon',
  'lotus-lights',
  'mallige-morning',
  'marigold-courtyard',
  'mysuru-royal',
  'naadu',
  'nam-mane',
  'peacock-hall-3d',
  'petal-post',
  'sealed-in-gold',
  'silk-and-kolam',
  'temple-doors',
  'woodland-birthday',
];

function resolveChromium(): string {
  const envPath = process.env.PROBE_CHROMIUM;
  if (envPath && fs.existsSync(envPath)) return envPath;
  const cached = path.join(os.homedir(), '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
  if (fs.existsSync(cached)) return cached;
  throw new Error(`Preinstalled Chromium not found at ${cached}; set PROBE_CHROMIUM.`);
}

async function waitForServer(url: string, tries = 60): Promise<void> {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still booting.
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Preview server did not respond at ${url}`);
}

test('daily responsive scan: 0 overflow and 0 duplicate #details controls across all 14 templates at 360/390', async ({
  browser,
}) => {
  test.setTimeout(1200000);
  const chromiumPath = resolveChromium();
  fs.mkdirSync(PROBE_OUT_DIR, { recursive: true });

  const astroBin = path.resolve('node_modules/.bin/astro');
  const server = spawn(
    astroBin,
    ['preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--ignore-lock'],
    { cwd: process.cwd(), stdio: 'ignore' },
  );

  const failures: string[] = [];

  try {
    await waitForServer(`${PREVIEW_ORIGIN}/`);

    const checkTemplate = async (slug: string) => {
      const url = `${PREVIEW_ORIGIN}/invitations/${slug}/`;

      // (a) Empirical probe (phones matrix, light scheme) — checks 360/390 (+ other phone widths)
      try {
        const { stdout } = await execFileAsync(
          process.execPath,
          [PROBE_SCRIPT, url, slug, PROBE_OUT_DIR],
          {
            env: {
              ...process.env,
              PROBE_MATRIX: 'phones',
              PROBE_SCHEMES: 'light',
              PROBE_CHROMIUM: chromiumPath,
              PROBE_WAIT_MS: '800',
            },
            maxBuffer: 10 * 1024 * 1024,
          },
        );
        const report = JSON.parse(stdout) as {
          results: Record<
            string,
            {
              viewport: { width: number };
              horizontalOverflow?: boolean;
              overflowPx?: number;
              topOffenders?: { tag: string; cls: string; id: string | null }[];
            }
          >;
        };
        for (const [vpKey, entry] of Object.entries(report.results)) {
          if (entry.horizontalOverflow && (entry.viewport.width === 360 || entry.viewport.width === 390)) {
            const top = entry.topOffenders?.[0];
            const selector = top
              ? top.id
                ? `#${top.id}`
                : top.cls
                  ? `.${top.cls.trim().split(/\s+/)[0]}`
                  : top.tag
              : 'unknown';
            failures.push(`${slug} ${vpKey} overflow +${entry.overflowPx ?? '?'}px ${selector}`);
          }
        }
      } catch (error) {
        const err = error as { stdout?: string; message?: string };
        if (err.stdout) {
          try {
            const report = JSON.parse(err.stdout) as {
              results: Record<
                string,
                {
                  viewport: { width: number };
                  horizontalOverflow?: boolean;
                  overflowPx?: number;
                  topOffenders?: { tag: string; cls: string; id: string | null }[];
                }
              >;
            };
            for (const [vpKey, entry] of Object.entries(report.results)) {
              if (entry.horizontalOverflow) {
                const top = entry.topOffenders?.[0];
                const selector = top
                  ? top.id
                    ? `#${top.id}`
                    : top.cls
                      ? `.${top.cls.trim().split(/\s+/)[0]}`
                      : top.tag
                  : 'unknown';
                failures.push(`${slug} ${vpKey} overflow +${entry.overflowPx ?? '?'}px ${selector}`);
              }
            }
          } catch {
            failures.push(`${slug} probe error: ${err.message ?? String(error)}`);
          }
        } else {
          failures.push(`${slug} probe error: ${err.message ?? String(error)}`);
        }
      }

      // (b) Post-open DOM assertion at 360 and 390 for overflow + duplicate #details controls
      for (const width of [360, 390]) {
        const context = await browser.newContext({
          viewport: { width, height: 800 },
          hasTouch: true,
          isMobile: true,
        });
        const page = await context.newPage();
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded' });
          await page
            .waitForFunction(
              () => document.querySelector('[data-scene]')?.classList.contains('opened'),
              null,
              { timeout: 16000 },
            )
            .catch(() => {});
          await page.waitForTimeout(450);

          const check = await page.evaluate(() => {
            const isVisible = (el: Element | null): boolean => {
              if (!el || !(el instanceof HTMLElement)) return false;
              if (el.hidden) return false;
              const cs = getComputedStyle(el);
              if (cs.display === 'none' || cs.visibility === 'hidden') return false;
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            };

            const vw = window.innerWidth;
            const docSW = document.documentElement.scrollWidth;
            const openBtn = document.querySelector('[data-open]');
            const openVisible = isVisible(openBtn);
            const skipLinks = [...document.querySelectorAll('[data-skip]')].filter(isVisible);
            const stageDetailsLinks = [
              ...document.querySelectorAll(
                '[class*="stage-actions"] a[href="#details"], .stage-actions a[href="#details"]',
              ),
            ].filter(isVisible);

            const dupSelectors: string[] = [];
            if (openVisible && skipLinks.length > 0) {
              dupSelectors.push('[data-skip]');
            }
            if (openVisible && stageDetailsLinks.length > 0) {
              for (const el of stageDetailsLinks) {
                const sel = el.hasAttribute('data-skip')
                  ? 'a[href="#details"][data-skip]'
                  : `a[href="#details"].${(el.className || '').trim().split(/\s+/)[0] || 'stage-link'}`;
                if (!dupSelectors.includes(sel)) dupSelectors.push(sel);
              }
            }

            return {
              overflowPx: docSW > vw + 1 ? docSW - vw : 0,
              dupSelectors,
            };
          });

          if (check.overflowPx > 0) {
            failures.push(`${slug} ${width} post-open-overflow +${check.overflowPx}px`);
          }
          for (const sel of check.dupSelectors) {
            failures.push(`${slug} ${width} duplicate ${sel}`);
          }
        } finally {
          await context.close();
        }
      }
    };

    for (const slug of TEMPLATES) {
      await checkTemplate(slug);
    }
  } finally {
    server.kill('SIGTERM');
  }

  expect(failures, failures.join('\n')).toEqual([]);
});
