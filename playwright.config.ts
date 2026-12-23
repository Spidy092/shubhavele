import process from 'node:process';
import { defineConfig, devices } from '@playwright/test';

const chromiumExecutable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const crossBrowser = process.env.CROSS_BROWSER === '1';
if (process.argv.some((arg) => arg.includes('daily-responsive-scan'))) {
  process.env.PW_INCLUDE_DAILY_SCAN = '1';
}
const includeDailyScan = process.env.PW_INCLUDE_DAILY_SCAN === '1';
const baseURL = 'http://127.0.0.1:4322';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.?(c|m)[jt]s?(x)',
  testIgnore: includeDailyScan ? [] : ['**/daily-responsive-scan.spec.ts'],
  workers: 2,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...(chromiumExecutable ? { launchOptions: { executablePath: chromiumExecutable, args: ['--no-sandbox', '--disable-dev-shm-usage'] } } : {}) } },
    ...(crossBrowser ? [
      { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
      { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    ] : []),
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4322 --ignore-lock',
    url: baseURL,
    reuseExistingServer: false,
  },
});
