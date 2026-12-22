// Filesystem-only prerequisite check. Never installs or launches browsers.
import { accessSync, constants, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const shell = 'chromium-headless-shell';

export function browserInputs(root, env) {
  const studio = resolve(root,'studio-source');
  const studioOverride = env.CHROME_BINARY ? 'CHROME_BINARY' : 'CHROMIUM';
  const lane = (label, from, engine, option, cwd=root, module='playwright') => ({
    label, from:resolve(root,from), engine, cwd, module,
    override:option && env[option] ? {name:option,value:env[option]} : undefined,
  });
  const cli = (label, engine, option) =>
    lane(label,'playwright.config.ts',engine,option,root,'@playwright/test');
  return [
    lane('Customer and catalogue Chromium','tests/customer-renderer-browser.mjs',shell,'PLAYWRIGHT_CHROMIUM_EXECUTABLE'),
    cli('Playwright project Chromium',shell,'PLAYWRIGHT_CHROMIUM_EXECUTABLE'),
    cli('Playwright project Firefox','firefox'),
    cli('Playwright project WebKit','webkit'),
    lane('Photo Studio desk Chromium','studio-source/service/tests/staff-browser.cjs',shell,studioOverride),
    lane('Album PDF Chromium','studio-source/album/pdf-revision.browser.cjs',shell,studioOverride),
    lane('Photo Studio QA Chromium','studio-source/qa/run.cjs',shell,'CHROME_BINARY',studio),
  ];
}

function readPlaywright(input) {
  const request = createRequire(input.from);
  const entry = input.module==='@playwright/test'
    ? createRequire(request.resolve('@playwright/test/package.json')) : request;
  const manifest = entry.resolve('playwright/package.json');
  return { version:entry('playwright/package.json').version, load:createRequire(manifest) };
}

function managedPath(installation, engine) {
  // Use the lockfile's actual platform/revision resolution, including the
  // headless shell rather than Chromium's normal executablePath().
  const info = installation.load('playwright-core/lib/coreBundle')
    .registry?.registry?.findExecutable(engine);
  const path = info?.executablePath();
  if (!path) throw Error('Managed browser path missing');
  return { path, revision:info.directory ? basename(info.directory) : engine, version:info.browserVersion };
}

function fileIsExecutable(path) {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path,constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function inspectBrowserInputs(root, env = process.env, deps = {}) {
  const { read = readPlaywright, managed = managedPath, executable = fileIsExecutable } = deps;
  const checked = [];
  const problems = [];
  if (env.PLAYWRIGHT_BROWSERS_PATH && env.PLAYWRIGHT_BROWSERS_PATH!=='0' &&
      !isAbsolute(env.PLAYWRIGHT_BROWSERS_PATH)) {
    return { checked, problems:[{
      lane:'Managed browser cache', code:'RELATIVE_CACHE',
      message:'Set PLAYWRIGHT_BROWSERS_PATH to an absolute cache path or 0 for a package-local cache.',
    }] };
  }

  for (const input of browserInputs(root,env)) {
    const fail = (code,message) => problems.push({lane:input.label,code,message});
    let pw;
    try { pw=read(input); }
    catch {
      fail('PACKAGE_MISSING',input.module==='@playwright/test'
        ? 'Cannot resolve @playwright/test with its Playwright dependency. Restore the root lockfile dependencies.'
        : 'Cannot resolve playwright from this entry point. Restore the lockfile dependencies accessible to it.');
      continue;
    }

    if (input.override) {
      if (executable(resolve(input.cwd,input.override.value))) {
        checked.push({lane:input.label,source:input.override.name});
      } else {
        fail('OVERRIDE_NOT_EXECUTABLE',`Set ${input.override.name} to a regular executable file visible to this entry point.`);
      }
      continue;
    }

    let required;
    try { required=managed(pw,input.engine); }
    catch {
      fail('MANAGED_PATH_UNRESOLVED',`Playwright ${pw.version} did not resolve its managed ${input.engine} executable on this platform. Verify the pinned installation.`);
      continue;
    }
    if (!executable(required.path)) {
      const version=required.version ? ` (browser ${required.version})` : '';
      fail('MANAGED_BROWSER_MISSING',`Playwright ${pw.version} requires ${required.revision}${version}. Use a pre-provisioned cache for this lockfile and platform.`);
    } else {
      checked.push({lane:input.label,source:`Playwright ${pw.version}: ${required.revision}`});
    }
  }
  return {checked,problems};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const {checked,problems}=inspectBrowserInputs(root);
  for (const item of checked) console.log(`PRESENT ${item.lane}: ${item.source}`);
  for (const problem of problems) console.error(`BLOCKED ${problem.lane} [${problem.code}]: ${problem.message}`);
  process.exitCode=problems.length ? 1 : 0;
  console.log(problems.length ? `${problems.length} missing or invalid browser prerequisite(s).`
    : 'Browser executable inputs are present; launch and OS libraries are not verified.');
}
