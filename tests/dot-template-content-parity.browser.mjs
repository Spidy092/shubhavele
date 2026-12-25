// Standalone synthetic content parity exercise of the common saved renderer.
// No product route, original demo art, payment or publication operation.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {INVITATION_TEMPLATES,emptyInvitation,normalizeInvitation,renderInvitationHtml} from '../workers/shared/invitations.mjs';
import {resolveTemplateVersion} from '../workers/application/template-version.mjs';

const widths=[320,360,390,768,1440];
const captures=process.env.DOT_TEMPLATE_CAPTURE_DIR;
if(captures)await mkdir(captures,{recursive:true});
const captureIds=new Set(['naadu','woodland-birthday','classic-ivory','midnight-groove']);
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
const requests=[],results=[];
try {
  const context=await browser.newContext({javaScriptEnabled:false,reducedMotion:'reduce'});
  await context.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
  const page=await context.newPage();
  let initialCases=0,editedCases=0;
  for(const id of Object.keys(INVITATION_TEMPLATES)){
    const pins=resolveTemplateVersion(id,4);
    const starting={
      ...emptyInvitation(id),
      title:'Before · '+id,
      celebrants:'ಸಂಭ್ರಮಕರ ದೀರ್ಘ ಹೆಸರು · उत्सव · Fictional long names',
      description:'Before description for the synthetic celebration',
      eventDate:'2028-07-15',eventTime:'16:30',venue:'Before venue',
      address:'A fictional long venue address for wrapping',
      sections:[
        {id:'visible',type:'text',enabled:true,title:'First guest note',text:'Visible copy A'},
        {id:'retained',type:'text',enabled:false,title:'Retained guest note',text:'Stored optional copy B'},
        {id:'empty',type:'note',enabled:true,title:'',text:''}
      ]
    };
    if(id==='naadu')starting.ceremonies=[
      {id:'actual',enabled:true,title:'Fictional ceremony',date:'2028-07-15',time:'16:30',timeZone:'Asia/Kolkata',venue:'Fictional hall'},
      {id:'omitted',enabled:false,title:'Stored ceremony note',date:'2028-07-15',time:'',timeZone:'',venue:''}
    ];
    const initial=normalizeInvitation(starting,{templateId:id});
    const initialHtml=renderInvitationHtml({...structuredClone(initial),_versions:pins});
    const changed=normalizeInvitation({...structuredClone(initial),title:'After · '+id,venue:'After venue',
      description:'After description for the synthetic celebration',
      sections:[{...initial.sections[1],enabled:true},{...initial.sections[0],enabled:false},initial.sections[2]]
    },{templateId:id});
    assert.equal(changed.sections[1].text,'Visible copy A');
    const editedHtml=renderInvitationHtml({...changed,_versions:pins});
    // One baseline read on each design, before the same pin's edited content.
    await page.setViewportSize({width:390,height:850});
    await page.setContent(initialHtml);
    assert.equal(await page.locator('html').getAttribute('data-template'),id);
    assert.equal(await page.getByRole('heading',{level:1}).textContent(),'Before · '+id);
    assert.ok(await page.getByText('Visible copy A',{exact:true}).isVisible());
    assert.equal(await page.getByText('Stored optional copy B',{exact:true}).count(),0);
    initialCases++;
    for(const width of widths){
      await page.goto('about:blank'); // fresh document resets prior fragment navigation focus
      await page.setViewportSize({width,height:850});
      await page.setContent(editedHtml);
      await page.bringToFront();
      assert.equal(await page.locator('html').getAttribute('data-template'),id);
      assert.equal(await page.getByRole('heading',{level:1}).textContent(),'After · '+id);
      assert.equal(await page.getByText('Before venue',{exact:false}).count(),0);
      assert.ok(await page.getByText('After venue',{exact:false}).isVisible());
      assert.ok(await page.getByText('Stored optional copy B',{exact:true}).isVisible());
      assert.equal(await page.getByText('Visible copy A',{exact:true}).count(),0);
      assert.equal(await page.locator('#guest-section-visible,#guest-section-empty').count(),0);
      assert.equal(await page.locator('a[href="#guest-section-visible"],a[href="#guest-section-empty"]').count(),0);
      assert.equal(await page.locator('#guest-section-retained').count(),1);
      assert.equal(await page.locator('a[href="#guest-section-retained"]').count(),1);
      assert.equal(await page.locator('time[datetime="2028-07-15"]').count()>0,true);
      assert.equal(await page.locator('time[datetime="16:30"]').count()>0,true);
      if(id==='naadu'){
        assert.ok(await page.getByText('Fictional ceremony',{exact:true}).isVisible());
        assert.equal(await page.getByText('Stored ceremony note',{exact:true}).count(),0);
      }
      const checks=await page.evaluate(()=>{
        const links=[...document.querySelectorAll('a[href^="#"]')];
        return {overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
          allTargets:links.every(a=>!!document.getElementById(a.getAttribute('href').slice(1))),
          retainedTarget:document.getElementById('guest-section-retained')?.getAttribute('tabindex')};
      });
      assert.ok(checks.overflow<=1,id+' width '+width+' overflow '+checks.overflow);
      assert.equal(checks.allTargets,true,id+' unresolved anchor');
      assert.equal(checks.retainedTarget,'-1');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Skip to invitation');
      const direct=page.locator('a[href="#guest-section-retained"]');
      await direct.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'guest-section-retained',id+' keyboard focus '+width);
      if(captures&&captureIds.has(id)&&[390,1440].includes(width)){
        // Return to top for comparable full-page content capture.
        await page.locator('a.skip').focus();
        await page.screenshot({path:join(captures,id+'-'+width+'.png'),fullPage:true,animations:'disabled'});
      }
      results.push({id,width,overflow:checks.overflow});editedCases++;
    }
    assert.equal(renderInvitationHtml({...initial,_versions:pins}),initialHtml,id+' old HTML changed');
  }
  assert.deepEqual(requests,[],'synthetic no-media pages should not request external resources');
  console.log(JSON.stringify({designs:Object.keys(INVITATION_TEMPLATES).length,initialCases,editedCases,
    viewportWidths:widths,maxOverflow:Math.max(...results.map(x=>x.overflow)),unresolvedAnchors:0,networkRequests:requests.length,
    javaScriptEnabled:false,reducedMotion:'reduce'},null,2));
  await context.close();
}finally{await browser.close();}
