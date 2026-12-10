import puppeteer from 'puppeteer-core';
const BASE='http://localhost:12000';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function code(phone,purpose='login'){
  await fetch(BASE+'/api/auth/sms/request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,purpose})});
  const o=await fetch(BASE+`/api/auth/sms/outbox?phone=${encodeURIComponent(phone.replace(/[^\d+]/g,''))}`).then(r=>r.json());
  return o.messages.find(m=>m.purpose===purpose).code;
}
async function token(phone){
  const c=await code(phone);
  const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,code:c})}).then(r=>r.json());
  return r.token;
}
const browser=await puppeteer.launch({executablePath:'/usr/bin/chromium',headless:'new',args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--hide-scrollbars','--lang=ru-RU'],defaultViewport:{width:390,height:844,deviceScaleFactor:2}});
const page=await browser.newPage();
const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
await page.goto(BASE+'/?t='+Date.now(),{waitUntil:'networkidle0'});
await page.evaluate(()=>localStorage.clear());
await page.goto(BASE+'/?t='+Date.now(),{waitUntil:'networkidle0'});
await sleep(600);
await page.screenshot({path:'/tmp/01-auth.png'});
for (const [name,phone,hash] of [['pass','+7 900 111-22-33','#/city'],['driver','+7 900 222-33-44','#/city'],['admin','+7 900 000-00-01','#/admin']]) {
  const t=await token(phone);
  await page.goto(BASE+'/css/styles.css');
  await page.evaluate((t)=>{localStorage.setItem('koktaxi_token',t); sessionStorage.clear();},t);
  await page.goto(BASE+'/?t='+Date.now()+hash,{waitUntil:'networkidle0'});
  await sleep(1800);
  await page.screenshot({path:`/tmp/02-${name}.png`});
  if(name!=='admin'){
    const btn=await page.$('[data-sheet-toggle]');
    if(btn){ await btn.click(); await sleep(700); await page.screenshot({path:`/tmp/03-${name}-sheet.png`}); }
  }
  const audit=await page.evaluate(()=>({body:document.body.scrollWidth,client:document.body.clientWidth,view:document.querySelector('#view')?.scrollWidth,bad:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>document.body.clientWidth+1||r.left<-1)}).slice(0,8).map(e=>`${e.tagName}.${e.className}`)}));
  console.log(name,JSON.stringify(audit));
}
console.log('errors',errors.slice(0,10));
await browser.close();
