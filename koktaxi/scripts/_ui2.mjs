import puppeteer from 'puppeteer-core';
const BASE='http://localhost:12000'; const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function token(phone){await fetch(BASE+'/api/auth/sms/request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,purpose:'login'})});const o=await fetch(BASE+`/api/auth/sms/outbox?phone=${encodeURIComponent(phone.replace(/[^\d+]/g,''))}`).then(r=>r.json());const c=o.messages.find(m=>m.purpose==='login').code;return (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,code:c})}).then(r=>r.json())).token;}
const b=await puppeteer.launch({executablePath:'/usr/bin/chromium',headless:'new',args:['--no-sandbox','--disable-dev-shm-usage','--hide-scrollbars'],defaultViewport:{width:390,height:844,deviceScaleFactor:2}});
const p=await b.newPage(); const errors=[]; p.on('pageerror',e=>errors.push(e.message)); p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
const t=await token('+7 900 111-22-33');
await p.goto(BASE+'/css/styles.css'); await p.evaluate(t=>{localStorage.clear();localStorage.setItem('koktaxi_token',t);localStorage.setItem('koktaxi_lang','ru');sessionStorage.clear();},t);
await p.goto(BASE+'/?t='+Date.now()+'#/city',{waitUntil:'networkidle0'}); await sleep(1500);
await p.click('.map-top [data-menu-toggle]'); await sleep(400); await p.click('[data-lang="kk"]'); await sleep(1200); await p.click('.menu-close'); await sleep(700); await p.screenshot({path:'/tmp/07-kz-city.png'});
// open sheet and submit a request
await p.click('.sheet-peek'); await sleep(700);
await p.type('#req-to','Аэропорт Алматы');
await p.click('#req-submit'); await sleep(2200); await p.screenshot({path:'/tmp/08-kz-submitted.png'});
// RU intercity
await p.evaluate(()=>localStorage.setItem('koktaxi_lang','ru')); await p.goto(BASE+'/?t='+Date.now()+'#/intercity',{waitUntil:'networkidle0'}); await sleep(1500); await p.screenshot({path:'/tmp/09-intercity.png'});
// profile
await p.goto(BASE+'/?t='+Date.now()+'#/profile',{waitUntil:'networkidle0'}); await sleep(1200); await p.screenshot({path:'/tmp/10-profile.png'});
console.log('errors',errors.slice(0,10));
await b.close();
