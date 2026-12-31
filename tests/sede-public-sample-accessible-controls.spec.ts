import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.use({viewport:{width:320,height:844},reducedMotion:'reduce',serviceWorkers:'block'});

async function ordinarySample(page:Page,baseURL:string,route:string){
  const origin=new URL(baseURL).origin;
  const outside:string[]=[],errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async intercepted=>{
    const request=intercepted.request();
    if(new URL(request.url()).origin!==origin||request.method()!=='GET'){
      outside.push(request.method()+' '+request.url());return intercepted.abort();
    }
    if(['image','media'].includes(request.resourceType()))return intercepted.abort();
    return intercepted.continue();
  });
  await page.goto(route);
  return ()=>{expect(outside).toEqual([]);expect(errors).toEqual([]);};
}

test('Vikram and Kavya seal exposes its visible name and opens by keyboard', async({page,baseURL})=>{
  const clean=await ordinarySample(page,baseURL!,'/invitations/vikram-kavya/');
  const seal=page.locator('#seal');
  await expect(seal).toBeVisible();
  await expect(seal).toHaveText(/^V\s*K$/);
  const result=await new AxeBuilder({page}).include('#seal').withRules(['label-content-name-mismatch']).analyze();
  expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
  await expect(seal).toHaveAccessibleName('V K: Open the invitation');
  await expect(seal).toBeFocused();
  await seal.press('Enter');
  await expect(page.locator('#cover')).toBeHidden();
  await expect(page.locator('#hero')).toBeFocused();
  await expect(page.getByRole('heading',{name:'Muhurtham',exact:true})).toBeVisible();
  clean();
});

test('Ivory Editorial decorative repeated ticker is not an invalid named generic element',async({page,baseURL})=>{
  const clean=await ordinarySample(page,baseURL!,'/invitations/ivory-editorial/');
  const ticker=page.locator('.iv-ticker');
  await expect(ticker).toBeVisible();
  await expect(ticker).toContainText('The wedding issue');
  const result=await new AxeBuilder({page}).include('.iv-ticker').withRules(['aria-prohibited-attr']).analyze();
  expect(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))).toEqual([]);
  await expect(ticker).toHaveAttribute('aria-hidden','true');
  await expect(ticker).not.toHaveAttribute('aria-label',/.+/);
  // The decorative words remain visible, while essential information remains
  // available in its original semantic content and navigation.
  await expect(page.getByRole('heading',{name:'Aryan Khanna & Myra Kapoor'})).toBeVisible();
  await expect(page.locator('[data-event-date]')).toContainText('7 March 2027');
  await expect(page.locator('[data-event-venue]')).toContainText('The Print House');
  const nav=page.getByRole('navigation',{name:'In this issue'});
  const details=nav.getByRole('link',{name:/The celebrations/});
  await details.press('Enter');
  await expect(page).toHaveURL(/#details$/);
  await expect(page.locator('#details')).toBeVisible();
  clean();
});
