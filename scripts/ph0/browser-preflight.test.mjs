import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { browserInputs, inspectBrowserInputs } from './browser-preflight.mjs';

const root=resolve('fixture-repo');
const known={version:'fixture-locked'};
const read=()=>known;
const managed=(pw,engine)=>({path:resolve(root,engine),revision:engine+'-1234'});
const mocked={read,managed,executable:()=>true};

test('plans the two root Chromium lanes, mandatory Firefox/WebKit and three distinct Studio lanes',()=>{
  const lanes=browserInputs(root,{PLAYWRIGHT_CHROMIUM_EXECUTABLE:'root-bin',CHROMIUM:'phase-bin'});
  assert.deepEqual(lanes.map(x=>x.override?.name),[
    'PLAYWRIGHT_CHROMIUM_EXECUTABLE','PLAYWRIGHT_CHROMIUM_EXECUTABLE',undefined,undefined,
    'CHROMIUM','CHROMIUM',undefined,
  ]);
  assert.deepEqual(lanes.map(x=>x.engine),[
    'chromium-headless-shell','chromium-headless-shell','firefox','webkit',
    'chromium-headless-shell','chromium-headless-shell','chromium-headless-shell',
  ]);
  assert.equal(lanes.at(-1).cwd,resolve(root,'studio-source'));
  assert.equal(lanes[1].module,'@playwright/test');
  assert.equal(lanes[2].module,'@playwright/test');
  assert.equal(lanes[0].module,'playwright');
});

test('CHROME_BINARY takes precedence for the phase8 desk/PDF and is also used by standalone Studio QA',()=>{
  const lanes=browserInputs(root,{CHROME_BINARY:'primary',CHROMIUM:'ignored'});
  for(const lane of lanes.slice(-3)) assert.deepEqual(lane.override,{name:'CHROME_BINARY',value:'primary'});
  const paths=[];
  const results=inspectBrowserInputs(root,{CHROME_BINARY:'primary'},{
    ...mocked,executable(path){paths.push(path);return true;},
  });
  assert.equal(results.problems.length,0);
  assert.deepEqual(paths.slice(-3),[resolve(root,'primary'),resolve(root,'primary'),resolve(root,'studio-source/primary')]);
});

test('no missing engine is silently skipped when Chromium has an override',()=>{
  const r=inspectBrowserInputs(root,{PLAYWRIGHT_CHROMIUM_EXECUTABLE:'root-bin',CHROME_BINARY:'studio-bin'},{
    ...mocked,executable(path){return !['firefox','webkit'].some(v=>path.endsWith(v));},
  });
  assert.equal(r.checked.length,5);
  assert.deepEqual(r.problems.map(x=>[x.lane,x.code]),[
    ['Playwright project Firefox','MANAGED_BROWSER_MISSING'],['Playwright project WebKit','MANAGED_BROWSER_MISSING'],
  ]);
  assert.match(r.problems[0].message,/Playwright fixture-locked requires firefox-1234/);
});

test('missing root runner dependency and unsupported Playwright registry are distinguished',()=>{
  const r=inspectBrowserInputs(root,{},{
    ...mocked,
    read(lane){if(lane.module==='@playwright/test')throw Error('private detail');return known;},
    managed(){ throw Error('private detail'); },
  });
  assert.equal(r.checked.length,0);
  assert.equal(r.problems.filter(x=>x.code==='PACKAGE_MISSING').length,3);
  assert.equal(r.problems.filter(x=>x.code==='MANAGED_PATH_UNRESOLVED').length,4);
  assert.doesNotMatch(JSON.stringify(r),/private detail/);
});

test('checks overrides as local executable files without executing them, and does not echo paths',t=>{
  const scratch=mkdtempSync(join(tmpdir(),'browser-prereq-test-'));
  t.after(()=>rmSync(scratch,{recursive:true,force:true}));
  const binary=join(scratch,'private-marker');
  writeFileSync(binary,'This is deliberately not a valid program. File metadata only.');
  chmodSync(binary,0o755);
  const deps={read,managed:()=>({path:binary,revision:'fixture-engine-1'})};
  const ready=inspectBrowserInputs(root,{PLAYWRIGHT_CHROMIUM_EXECUTABLE:binary,CHROME_BINARY:binary},deps);
  assert.equal(ready.checked.length,7);
  assert.deepEqual(ready.problems,[]);
  const directory=inspectBrowserInputs(root,{PLAYWRIGHT_CHROMIUM_EXECUTABLE:scratch},deps);
  assert.equal(directory.problems.filter(x=>x.code==='OVERRIDE_NOT_EXECUTABLE').length,2);
  assert.doesNotMatch(JSON.stringify(directory),/browser-prereq-test-/);
  chmodSync(binary,0o644);
  if(process.platform!=='win32') assert.equal(inspectBrowserInputs(root,{},deps).problems.length,7);
});

test('rejects ambiguous relative cache paths but accepts the package-local Playwright cache setting',()=>{
  assert.equal(inspectBrowserInputs(root,{PLAYWRIGHT_BROWSERS_PATH:'relative/cache'},mocked).problems[0].code,'RELATIVE_CACHE');
  assert.equal(inspectBrowserInputs(root,{PLAYWRIGHT_BROWSERS_PATH:'0'},mocked).checked.length,7);
});
