const {assert,fs,path,digest,noOverflow}=require('./lib.cjs');const cp=require('node:child_process');
module.exports=async function albums(t,g){const {page:p,record,art}=t, a=p.locator('.al-host'), field=k=>a.locator('[data-input="'+k+'"]'), act=k=>a.locator('[data-act="'+k+'"]'), values=g.expected.map(x=>x.id);
 await t.gotoArea('Album');await a.getByText(/^Couple-approved selection · Gallery v[1-9]\d*$/).waitFor();
 assert.deepEqual((await field('photo').locator('option').evaluateAll(els=>els.map(e=>e.value).filter(Boolean))).sort(),[...values].sort());
 record('Album source exactly equals eight frozen proof IDs, not the seven later working picks',8);
 await field('title').fill('Monsoon Atlas QA');await field('title').press('Tab');await field('spreadtitle').fill('Rain porch');await field('spreadtitle').press('Tab');await field('layout').selectOption('mat');await field('photo').selectOption(values[0]);await field('x').focus();await field('x').press('Home');await field('x').press('ArrowRight');await field('side').selectOption('right');await field('photo').selectOption(values[1]);
 await act('add').click();await field('mode').selectOption('panorama');await field('layout').selectOption('diptych');await field('photo').selectOption(values[2]);await field('frame').selectOption('1');await field('photo').selectOption(values[3]);await field('spreadtitle').fill('Garden lights');await field('spreadtitle').press('Tab');
 await a.getByRole('button',{name:'Open spread 1',exact:true}).click();assert.equal(await field('mode').inputValue(),'pages');assert.equal(await field('spreadtitle').inputValue(),'Rain porch');await field('side').selectOption('left');assert.equal(await field('x').inputValue(),'1');await a.getByRole('button',{name:'Open spread 2',exact:true}).click();assert.equal(await field('layout').inputValue(),'diptych');
 record('Two independent spreads retain separate construction, crops/photos and captions',{one:'two separate pages',two:'panoramic diptych'});
 await act('freeze').click();await act('approve').waitFor();await p.waitForFunction(()=>!document.querySelector('[data-act="approve"]')?.disabled && !!document.querySelector('[data-act="approve"]'));
 await field('reviewer').fill('QA reviewer');await field('comment').fill('Approved the first exact spread');await act('approve').click();await act('rnext').click();await field('comment').fill('Approved garden crop');await act('approve').click();await a.getByText(/2\/2 spreads approved/).waitFor();record('Two spreads approved independently on an immutable revision',true);
 record('Album phone layout',await noOverflow(p,'album review'));
 await t.printAlbum(a);await p.reload();await t.gotoArea('Album');await act('proofs').click();await a.getByText(/2\/2 spreads approved/).waitFor();record('Stored album proof and both approval decisions survive reload',true);
 return true;
}
