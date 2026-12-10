import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

// Read-only browser smoke. Needs an explicitly allowlisted QA origin and private optional sign-in state.
const qa=new URL(process.env.ALEMSI_QA_ORIGIN??'http://127.0.0.1:3000');
if(qa.username||qa.password||qa.pathname!=='/'||qa.search||qa.hash||(!['localhost','127.0.0.1'].includes(qa.hostname)&&qa.protocol!=='https:'))throw new Error('ALEMSI_QA_ORIGIN no válida');
if(qa.protocol==='https:'&&process.env.ALEMSI_QA_CONFIRM_ORIGIN!==qa.origin)throw new Error('Confirma la URL de QA exacta; no uses dominio productivo');
const targetPaths=process.argv.slice(2);
if(!targetPaths.length)throw new Error('Indica al menos una ruta de lectura de la aplicación');
let chromium;
try{({chromium}=await import(process.env.ALEMSI_PLAYWRIGHT_MODULE??'playwright'));}catch{throw new Error('Se requiere Playwright local (no se instala automáticamente)')}
const out=process.env.ALEMSI_QA_VISUAL_OUT??'qa-responsive-evidence';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.ALEMSI_CHROMIUM_PATH||undefined,headless:true});
const result=[];
const widths=[[320,720],[390,844],[768,1024],[1440,900]];
try{
 for(const [width,height] of widths){
  const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<1000,storageState:process.env.ALEMSI_QA_STORAGE_STATE,serviceWorkers:'block'});
  // Reject writes early; authorization/storage state is supplied separately, never printed.
  await context.route('**/*',route=>{
   const req=route.request();
   if(!['GET','HEAD','OPTIONS'].includes(req.method()))return route.abort();
   if(req.isNavigationRequest()&&new URL(req.url()).origin!==qa.origin)return route.abort();
   return route.continue();
  });
  for(const [i,path] of targetPaths.entries()){
   const url=new URL(path,qa);
   if(url.origin!==qa.origin||!path.startsWith('/')||path.startsWith('//'))throw new Error('Ruta fuera del QA fijado');
   const name=String(i+1)+'-'+width;
   const page=await context.newPage();
   try{
    const resp=await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000});
    await page.locator('body').waitFor({timeout:10000});await page.evaluate(()=>document.fonts?.ready);
    const state=await page.evaluate(()=>{
     const width=document.documentElement.clientWidth;
     const overflow=Math.max(document.body.scrollWidth,document.documentElement.scrollWidth);
     const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
     const login=Array.from(document.querySelectorAll('input[type=password]')).some(visible);
     const oversized=[...document.querySelectorAll('main table,main [role=grid], main form,main button')].filter(e=>{
      if(!visible(e))return false;
      const r=e.getBoundingClientRect();return r.right>width+2&&r.width>width;
     }).slice(0,12).map(e=>e.tagName);
     return {width,overflow,login,oversized,headings:[...document.querySelectorAll('h1')].filter(visible).map(e=>e.textContent?.trim())};
    });
    const isLogin=/\/(login|sign-in|signin)(\/|$)/i.test(new URL(page.url()).pathname)||state.login;
    const expected=process.env.ALEMSI_QA_EXPECT_AUTH!=='0';
    await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});
    result.push({name,path,width,height,http:resp?.status()??null,...state,pass:Boolean(resp?.ok()&&state.overflow<=state.width+2&&state.oversized.length===0&&(!expected||!isLogin)),blocked:expected&&isLogin?'SESIÓN_QA_REQUERIDA':null,physicalDevice:false});
   }catch(err){result.push({name,path,width,height,pass:false,error:err?.message,physicalDevice:false})}
   finally{await page.close()}
  }
  await context.close();
 }
}finally{await browser.close()}
await writeFile(join(out,'results.json'),JSON.stringify({origin:qa.origin,kind:'CHROMIUM VIEWPORT; NO CÁMARA O TELÉFONO REAL',result},null,2));
console.log(JSON.stringify(result.map(({name,pass,blocked,overflow,width})=>({name,pass,blocked,overflow,width}))));
if(result.some(r=>!r.pass))process.exitCode=1;
