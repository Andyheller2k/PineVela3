/** Installed browser presentation only; loopback responses supply synthetic roles. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 let signal;
 const installed=async(value)=>{
  if(signal)await command('Page.removeScriptToEvaluateOnNewDocument',{identifier:signal});
  signal=(await command('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(navigator,'standalone',{configurable:true,value:${value}});`})).identifier;
 };
 const contained=()=>evaluate('document.documentElement.scrollWidth<=innerWidth+1');
 for(const width of [320,390,768,1440])for(const theme of ['light','dark']){
  await test(`Installed welcome and account buttons ${width}-${theme}`,async()=>{
   await installed(true);await viewport(width,900);await load('/#/login',theme,false,{selector:'[data-native-welcome]'});
   await until("!document.getElementById('pv-app-launch')",'Saved-session check finishes');
   assert(await contained(),'Welcome fits the installed viewport');
   assert.equal(await evaluate('document.documentElement.dataset.appMode'),'installed');
   assert(await evaluate("document.querySelector('.native-welcome-card')&&document.querySelector('.native-welcome-artwork img')?.complete"),'The shared glass card and portrait render');
   assert.equal(await evaluate("document.querySelector('[data-native-welcome-login]').getAttribute('href')"),'#/login?mode=login');
   assert.equal(await evaluate("document.querySelector('[data-native-welcome-signup]').getAttribute('href')"),'#/login?mode=register');
   const paint=await evaluate("getComputedStyle(document.querySelector('.native-welcome-primary')).backgroundImage");
   assert(paint.includes(theme==='light'?'rgb(0, 53, 102)':'rgb(255, 214, 10)'),'Welcome action follows the selected theme');
   await capture(`installed-welcome-${width}-${theme}`);
   await evaluate("document.querySelector('[data-native-welcome-login]').click()");
   await until("!!document.querySelector('.login-credentials-form')",'Welcome opens the in-app login card');
   assert.equal(await evaluate('location.hash'),'#/login?mode=login');
   await evaluate("document.querySelector('[aria-label=\"PineVela welcome\"]').click()");
   await until("!!document.querySelector('[data-native-welcome]')",'The wordmark returns to welcome');
   await evaluate("document.querySelector('[data-native-welcome-signup]').click()");
   await until("!!document.querySelector('[autocomplete=name]')",'Welcome opens the signup card');
   assert.equal(await evaluate('location.hash'),'#/login?mode=register');
  });
 }
 await test('Installed welcome theme switch remains usable without a system button',async()=>{
  await installed(true);await viewport(390,844);await load('/#/login','light',false,{selector:'[data-native-welcome]'});
  await until("!document.getElementById('pv-app-launch')",'Welcome ready');
  assert(await evaluate("!!document.querySelector('.native-welcome [role=switch]')&&!document.querySelector('.native-welcome .theme-system-choice')"));
  await evaluate("document.querySelector('.native-welcome [role=switch]').click()");
  await until("document.documentElement.dataset.theme==='dark'",'Welcome toggles to dark');
  await evaluate("document.querySelector('.native-welcome [role=switch]').click()");
  await until("document.documentElement.dataset.theme==='light'",'Welcome toggles to light');
 });
 for(const [role,destination] of [['user','/user/dashboard'],['student','/resident/dashboard'],['merchant','/digital-market/onboard'],['manager','/manager/dashboard'],['staff','/staff/dashboard'],['admin','/admin/dashboard'],['field_officer','/field-officer']]){
  await test(`Installed saved ${role} session resumes instead of asking for login`,async()=>{
   await installed(true);await viewport(390,844);
   await load('/#/login','light',false,{role,setup:'resident-active',session:'slow',selector:'main'});
   await until(`location.hash===${JSON.stringify('#'+destination)}`,'Restored role destination');
   assert(await evaluate("!document.querySelector('.login-credentials-form')"),'A verified restored session skips the login form');
   await command('Page.reload');
   await until(`location.hash===${JSON.stringify('#'+destination)}&&!document.getElementById('pv-app-launch')`,'Reload retains the verified role');
   await evaluate("location.hash='#/login?mode=login'");
   await until(`location.hash===${JSON.stringify('#'+destination)}`,'Explicit installed login entry also resumes its verified account');
  });
 }
 await test('Temporary installed-session failure offers retry and never assumes signed out',async()=>{
  await installed(true);await load('/#/login','light',false,{role:'user',session:'retry',selector:'#session-retry-title'});
  assert.equal(await evaluate('location.hash'),'#/login');
  assert(await evaluate("!document.querySelector('.login-credentials-form')&&!document.querySelector('[data-native-welcome]')"));
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Retry connection').click()");
  await until("location.hash==='#/user/dashboard'",'Retry restores the server-selected account');
 });
 await test('Expired installed session returns to welcome without using stale browser identity',async()=>{
  await installed(true);await load('/#/login','light',false,{selector:'[data-native-welcome]'});
  await evaluate("localStorage.setItem('pinevela_user',JSON.stringify({id:'unverified',role:'admin'}))");
  await command('Page.reload');
  await until("!!document.querySelector('[data-native-welcome]')&&!document.getElementById('pv-app-launch')",'Server rejection leaves the guest welcome');
  assert.equal(await evaluate("localStorage.getItem('pinevela_user')"),null);
  assert.equal(await evaluate('location.hash'),'#/login');
 });
 for(const width of [390,940,1440])for(const theme of ['light','dark']){
  await test(`Public item header has its correct theme ${width}-${theme}`,async()=>{
   await installed(false);await viewport(width,900);
   await load('/#/pinemarket/items/browser-fixture-item-0',theme,false,{selector:'[data-market-listing-page]'});
   assert.equal(await evaluate('document.documentElement.dataset.appearance'),'public');
   const styles=await evaluate("(()=>{const f=document.querySelector('.public-header-search input'),link=document.querySelector('.public-header-search button[type=submit]'),menu=document.querySelector('.public-header-menu-toggle'),install=document.querySelector('.pv-install-button');return {field:getComputedStyle(f).backgroundColor,link:getComputedStyle(link).color,menu:menu.getClientRects().length?getComputedStyle(menu).color:null,install:install?.getClientRects().length?getComputedStyle(install).color:null}})()");
   assert.equal(styles.field,theme==='light'?'rgb(255, 255, 255)':'rgb(0, 29, 61)');
   for(const key of ['link','menu','install'])if(styles[key]!==null)assert.equal(styles[key],theme==='light'?'rgb(0, 29, 61)':'rgb(255, 214, 10)',key+' matches the public theme');
   assert(await contained(),'Public details stay within the viewport');
   await capture(`public-item-header-${width}-${theme}`);
  });
 }
 await test('Ordinary browser entry keeps the website login, including with a verified session',async()=>{
  await installed(false);await viewport(1440,900);
  for(const role of [undefined,'user']){
   await load('/#/login','light',false,{role,selector:'.login-credentials-form'});
   assert.equal(await evaluate('location.hash'),'#/login');
   assert(await evaluate("!document.querySelector('[data-native-welcome]')&&!!document.querySelector('[aria-label=\"PineVela home\"]')"));
  }
 });
};
