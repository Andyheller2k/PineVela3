/** Full-page marketplace fixtures; submissions remain loopback-only. */
module.exports=async({assert,test,viewport,load,evaluate,until,capture,pause,command})=>{
 const card='[data-listing-id="fixture-flexible"]';
 const dismissWelcome=async()=>{
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes("Got It, Let's Go!"))?.click()`);
  await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
  await pause(80);
 };
 const tap=async(selector,touch=false)=>{
  await dismissWelcome();
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`);await pause(80);
  const r=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  if(touch){await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r.x,y:r.y}]});await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  else {await command('Input.dispatchMouseEvent',{type:'mousePressed',...r,button:'left',clickCount:1});await command('Input.dispatchMouseEvent',{type:'mouseReleased',...r,button:'left',clickCount:1});}
 };
 const open=async(selector=card)=>{await dismissWelcome();await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);await until('!!document.querySelector("[data-market-listing-page]")','Independent listing page opens');await evaluate('document.fonts.ready.then(()=>true)');};
 const photoSelector='[data-market-gallery-cover] img';
 const originalPhoto='/icons/pinevela-192.png',firstOptionPhoto='/store-covers/campus-blue.svg',secondOptionPhoto='/store-covers/pinevela-logo.svg';
 const showPhoto=(src,label)=>until(`(()=>{const image=document.querySelector(${JSON.stringify(photoSelector)});return image?.getAttribute('src')===${JSON.stringify(src)}&&image.complete&&image.naturalWidth>0})()`,label);
 const pickOption=async(index,src)=>{
  await evaluate(`document.querySelectorAll('[data-market-listing-page] [data-market-price-option]')[${index}].click()`);
  await showPhoto(src,'The selected price option updates the main photograph');
 };
 for(const width of [320,390,675,768,1024,1440])for(const theme of ['light','dark'])for(const signedIn of [false,true])await test(`Marketplace page fits ${width}-${theme}-${signedIn?'buyer':'public'}`,async()=>{
  await viewport(width,844);await command('Emulation.setTouchEmulationEnabled',{enabled:width<640});
  await load('/#/'+(signedIn?'user/dashboard':'pinemarket'),theme,false,{...(signedIn?{role:'user'}:{}),selector:card});
  await tap(card+' .market-card-thumbnail img',width<640);
  await until('!!document.querySelector("[data-market-listing-page]")','Tapping the card image opens its full page');
  await until("document.querySelector('.market-reviews').textContent.includes('Purchase-verified review 1')",'Verified reviews load');
  const paint=await evaluate(`(()=>{const p=document.querySelector('[data-market-listing-page]'),actions=p.querySelector('[data-market-detail-actions]'),b=actions.querySelector('.market-buy-button'),r=actions.getBoundingClientRect(),s=getComputedStyle(b);return{url:location.hash,modal:!!p.closest('dialog'),overflow:p.scrollWidth>p.clientWidth||document.documentElement.scrollWidth>innerWidth,actions:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},paint:s.backgroundImage,color:s.color,primary:p.querySelector('[data-market-gallery-cover] img').getAttribute('src'),related:p.querySelectorAll('.market-related [data-listing-id]').length,options:p.querySelectorAll('[data-market-price-option]').length};})()`);
  assert(paint.url.includes('/items/fixture-flexible'),'Listing has its own URL');assert.equal(paint.modal,false,'Details are a page, not a dialog');assert.equal(paint.overflow,false,'No sideways overflow');
  assert(paint.actions.bottom<=845&&paint.actions.top>700&&paint.actions.left>=0&&paint.actions.right<=width+1,'Buying controls stay inside the bottom of the viewport');
  assert(paint.paint.includes(theme==='light'?'rgb(0, 53, 102)':'rgb(255, 195, 0)'),'The buy button follows the selected theme');
  assert.equal(paint.color,theme==='light'?'rgb(255, 255, 255)':'rgb(0, 29, 61)');assert.equal(paint.primary,originalPhoto);assert.equal(paint.options,3);assert(paint.related>0,'Similar services are discoverable');
  await pickOption(1,secondOptionPhoto);assert.equal(await evaluate("document.querySelectorAll('[data-market-price-option]')[1].getAttribute('aria-pressed')"),'true');
  await evaluate("document.querySelector('.market-reviews .market-text-button').click()");assert.equal(await evaluate("document.querySelectorAll('.market-review-list article').length"),12,'All reviews are reachable');
  await tap('.market-buy-button',width<640);await until(signedIn?"!!document.querySelector('dialog[aria-label=\"Request to Buy or Book\"]')":"!!document.querySelector('dialog[aria-label=\"Sign in to PineMarket\"]')",'Book keeps the existing request or authentication dialog');
  assert(await evaluate("!!document.querySelector('[data-market-listing-page]')"),'The detail page remains behind booking');
  await evaluate(signedIn?"document.querySelector('dialog[aria-label=\"Request to Buy or Book\"] button[aria-label=\"Close dialog\"]').click()":"document.querySelector('button[aria-label=\"Close sign-in prompt\"]').click()");
  await until("!document.querySelector('dialog[open]')",'Booking prompt closes back to details');
  await capture(`market-page-${width}-${theme}-${signedIn?'buyer':'public'}`);
 });
 for(const [id,signedIn,width,theme] of [
  ['fixture-flexible',false,390,'light'],
  ['fixture-flexible',true,1440,'dark'],
  ['fixture-goods',false,1440,'light'],
  ['fixture-goods',true,390,'dark']
 ])await test(`Marketplace option photos survive navigation ${id}-${signedIn?'buyer':'public'}`,async()=>{
  await viewport(width,844);
  await command('Emulation.setTouchEmulationEnabled',{enabled:width<640});
  const route=`/#/${signedIn?'user/dashboard':'pinemarket'}/items/${id}`;
  await load(route,theme,false,{...(signedIn?{role:'user'}:{}),selector:'[data-market-listing-page]'});
  await showPhoto(originalPhoto,'A fresh listing shows its original cover');
  await pickOption(1,secondOptionPhoto);
  await pickOption(0,firstOptionPhoto);
  await pickOption(2,originalPhoto);
  await pickOption(1,secondOptionPhoto);
  const chosenListing=await evaluate('location.hash');
  await tap('[data-market-gallery-thumbnails] button:first-child',width<640);
  await showPhoto(originalPhoto,'Selecting a thumbnail previews it inline');
  assert.equal(await evaluate("!!document.querySelector('dialog[data-image-viewer]')"),false);
  await tap('[data-market-gallery-cover]',width<640);
  await until(`document.querySelector('dialog[data-image-viewer] img')?.getAttribute('src')===${JSON.stringify(originalPhoto)}`,'Enlargement opens the displayed photo');
  await evaluate("document.querySelector('[aria-label=\"Close photographs\"]').click()");
  await showPhoto(originalPhoto,'Closing the viewer keeps the current preview');
  await evaluate("document.querySelector('.market-store-link').click()");
  await until("location.hash.includes('/stores/') && !!document.querySelector('[data-market-storefront]')",'Store opens in its own page');
  await evaluate('history.back()');
  await showPhoto(secondOptionPhoto,'Back restores the selected option photo');
  assert.equal(await evaluate('location.hash'),chosenListing);
  assert.equal(await evaluate("document.querySelectorAll('[data-market-price-option]')[1]?.getAttribute('aria-pressed')"),'true');
  await evaluate('history.forward()');
  await until("location.hash.includes('/stores/') && !!document.querySelector('[data-market-storefront]')",'Forward returns to the store');
  await evaluate('history.back()');
  await showPhoto(secondOptionPhoto,'Returning again retains the selected option photo');
  if(signedIn&&id==='fixture-flexible'){
   await tap('.market-buy-button');
   await until("!!document.querySelector('dialog[aria-label=\"Request to Buy or Book\"]')",'Booking opens with the selected option');
   const dialog='dialog[aria-label="Request to Buy or Book"]';
   const currentOption=await evaluate(`document.querySelector(${JSON.stringify(dialog+' [aria-pressed="true"] [data-price-label]')})?.textContent`);
   assert.equal(currentOption,'LongVideoEditingPackageWithoutSpaces');
   await evaluate(`document.querySelectorAll(${JSON.stringify(dialog+' [data-market-price-option]')})[0].click()`);
   await showPhoto(firstOptionPhoto,'Selecting an option in booking updates the listing photo');
   await evaluate(`document.querySelector(${JSON.stringify(dialog+' [aria-label="Close dialog"]')}).click()`);
   await showPhoto(firstOptionPhoto,'Closing booking keeps the updated photo');
  }
  await capture(`market-option-photo-${id}-${signedIn?'buyer':'public'}`);
 });
 for(const theme of ['light','dark'])await test(`Marketplace page navigation, caching and filters ${theme}`,async()=>{
  await viewport(390,844);await load('/#/user/dashboard',theme,false,{role:'user',selector:card});
  assert.equal(await evaluate("!!document.querySelector('.market-categories')"),false,'Categories no longer crowd the home screen');
  await evaluate("window.__pvMarketCover=document.querySelector('[data-listing-id=\"fixture-flexible\"] img');document.querySelector('.market-price-toggle').click()");
  await until("!!document.querySelector('.market-filter-categories')",'Categories live inside filters');
  await evaluate("[...document.querySelectorAll('.market-filter-categories button')].find(b=>b.textContent==='Services').click();document.querySelector('.market-filter-footer button').click()");
  await open();await tap('.market-related [data-listing-id] .market-card-title',true);
  await until("!location.hash.endsWith('/items/fixture-flexible')",'Related card opens the next product');
  await evaluate("document.querySelector('.market-back-button').click()");await until("location.hash.endsWith('/items/fixture-flexible')",'Back restores the previous product');
  await evaluate("document.querySelector('.market-back-button').click()");await until("!!document.querySelector('.market-price-toggle') && !document.querySelector('[data-market-listing-page]')",'Back restores catalog');
  assert(await evaluate("window.__pvMarketCover===document.querySelector('[data-listing-id=\"fixture-flexible\"] img')"),'Catalog images stay mounted while visiting product pages');
  assert.equal(await evaluate("document.querySelector('input[aria-label=\"Search marketplace items\"]').value"),'');
  assert(await evaluate("getComputedStyle(document.querySelector('.pv-companion-launcher')).display!=='none'"),'Floating AI is visible on phones');
  const iconStyle=await evaluate(`(()=>{const nav=document.querySelector('.user-bottom-navigation'),merchant=nav.querySelector('[data-navigation-id=merchant] .pv-nav-icon'),purchases=nav.querySelector('[data-navigation-id=digital-market] .pv-nav-icon');return {merchant:getComputedStyle(merchant).color,peer:getComputedStyle(purchases).color,marker:getComputedStyle(merchant,'::before').content}})()`);
  assert.equal(iconStyle.merchant,iconStyle.peer,'Idle Merchant has the same icon color as the other tabs');
  assert.equal(iconStyle.marker,'none','Idle Merchant has no permanent yellow circle');
  await evaluate("document.querySelector('.user-bottom-navigation [data-navigation-id=merchant]').click()");
  await until("!!document.querySelector('.market-merchant-page')",'Merchant nav opens its full page');
  assert.equal(await evaluate("!!document.querySelector('.market-merchant-page').closest('dialog')"),false);
  await until("getComputedStyle(document.querySelector('.user-bottom-navigation [data-navigation-id=merchant] .pv-nav-icon svg')).color==='rgb(0, 29, 61)'",'Selected Merchant icon turns blue');
  const highlight=await evaluate("(()=>{const style=getComputedStyle(document.querySelector('.user-bottom-navigation .pv-nav-indicator'));return {fill:style.backgroundImage,glow:style.boxShadow}})()");
  assert(highlight.fill.includes('rgb(255, 195, 0)')&&highlight.glow.includes('255, 195, 0'),'Selected Merchant has a gold glow in both themes');
  assert(await evaluate("document.querySelector('.market-merchant-page').textContent.includes('Registration Fee')&&!document.querySelector('.market-merchant-page').textContent.includes('plus selected monthly plan')"),'Only the registration fee is displayed on the Merchant introduction');
  const merchantCopy=await evaluate("document.querySelector('.market-merchant-page').innerText");
  assert(!merchantCopy.includes('Student Digital Store Gateway'),'The old gateway badge is absent');
  assert(merchantCopy.includes('reviewed by PineVela for quick approval'),'PineVela is named as the application reviewer');
  await evaluate("[...document.querySelectorAll('.market-merchant-page button')].find(b=>b.textContent.includes('Register Your Digital Market')).click()");
  await until("!!document.querySelector('dialog[open]')",'Merchant registration remains a popup');
  await capture('market-merchant-registration-'+theme);
 });
 for(const [width,height,fullPreview] of [[320,568,false],[393,752,true],[393,852,true],[430,932,true],[1440,850,true]])for(const theme of ['light','dark'])await test(`Merchant registration preview ${width}x${height} ${theme}`,async()=>{
  await viewport(width,height);
  await command('Emulation.setTouchEmulationEnabled',{enabled:width<640});
  await load('/#/user/dashboard/merchant',theme,false,{role:'user',selector:'.market-merchant-page'});
  await dismissWelcome();
  await until(`(()=>{const page=document.querySelector('.market-merchant-page');return [...page.querySelectorAll('button')].some(b=>b.textContent.trim()==='Register Your Digital Market')&&page.textContent.includes('0 GHS')})()`,'Registration preview with the configured fee');
  await evaluate('document.fonts.ready.then(()=>true)');
  const preview=await evaluate(`(()=>{
   const page=document.querySelector('.market-merchant-page');
   const button=[...page.querySelectorAll('button')].find(b=>b.textContent.trim()==='Register Your Digital Market');
   const r=button.getBoundingClientRect(),style=getComputedStyle(button),label=document.createRange();
   label.selectNodeContents(button.querySelector('span'));
   const chrome=[...document.querySelectorAll('.user-bottom-navigation,.user-bottom-navigation .pv-nav-indicator,.pv-companion-launcher')].filter(el=>el.getClientRects().length);
   const bottom=Math.min(innerHeight,...chrome.map(el=>el.getBoundingClientRect().top));
   const header=document.querySelector('.user-dashboard-header');
   const requirements=page.querySelector('ul');
   const x=r.left+r.width/2,y=r.top+r.height/2;
   return {
    x,y,buttonHeight:r.height,buttonBottom:r.bottom,buttonTop:r.top,availableBottom:bottom,
    pageBottom:page.getBoundingClientRect().bottom,headerBottom:header.getBoundingClientRect().bottom,
    reachable:button.contains(document.elementFromPoint(x,y)),labelLines:label.getClientRects().length,
    overflow:page.scrollWidth>page.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1,
    beforeRequirements:!!requirements&&!!(button.compareDocumentPosition(requirements)&Node.DOCUMENT_POSITION_FOLLOWING),
    requirements:page.querySelectorAll('ul>li').length,ink:style.color,fill:style.backgroundImage,
   };
  })()`);
  assert(preview.reachable&&preview.buttonTop>=preview.headerBottom&&preview.buttonBottom<=preview.availableBottom,`Register is visible and tappable before scrolling: ${JSON.stringify(preview)}`);
  assert(preview.buttonHeight>=44&&preview.labelLines===1,'The tap target and single-line label fit');
  assert(!preview.overflow,'The registration preview has no horizontal overflow');
  assert(preview.beforeRequirements&&preview.requirements===3,'The action comes before all three eligibility requirements');
  if(fullPreview)assert(preview.pageBottom<=preview.availableBottom,`All details fit above the phone controls: ${JSON.stringify(preview)}`);
  assert(preview.fill.includes(theme==='light'?'rgb(0, 53, 102)':'rgb(255, 195, 0)'),'The registration action follows the theme');
  assert.equal(preview.ink,theme==='light'?'rgb(255, 255, 255)':'rgb(0, 29, 61)');
  if(width===393&&height===852)await capture(`merchant-preview-${theme}-393x852`);
  if(width<640){
   await command('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:preview.x,y:preview.y}]});
   await command('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else await evaluate("document.querySelector('.merchant-registration-button').click()");
  await until("!!document.querySelector('dialog[open]')",'Registration opens the existing form');
 });
 for(const [width,theme]of [[390,'light'],[390,'dark'],[1440,'light'],[1440,'dark']])await test(`Marketplace page store and item ${width}-${theme}`,async()=>{
  await viewport(width,844);await load('/#/user/dashboard/items/fixture-goods',theme,false,{role:'user',selector:'[data-market-listing-page]'});
  assert.equal(await evaluate("document.querySelector('.market-buy-button').textContent.trim()"),'Buy now');
  await evaluate("document.querySelector('.market-store-link').click()");await until("!!document.querySelector('[data-market-storefront]')",'View store opens its own page');
  assert((await evaluate('location.hash')).includes('/stores/'));assert.equal(await evaluate("!!document.querySelector('[data-market-storefront]').closest('dialog')"),false);
  await until("document.querySelector('.market-reviews').textContent.includes('Purchase-verified review 1')",'Store reviews show');
  await capture(`market-store-${width}-${theme}`);
  await load('/#/user/dashboard?tab=options',theme,false,{role:'user',selector:'.user-options-card'});
  assert.equal(await evaluate("!!document.querySelector('.user-merchant-settings')"),false,'Duplicate settings merchant button is removed');
  const notifications=await evaluate("(()=>{const section=document.querySelector('.pv-device-settings');return {title:section?.querySelector('h3')?.textContent,controls:section?.querySelectorAll('input[type=checkbox]').length,oldCopy:section?.textContent.includes('Private alerts show a short summary')}})()");
  assert.equal(notifications.title,'Device notifications');
  assert.equal(notifications.controls,3,'Notification preference controls are still present');
  assert.equal(notifications.oldCopy,false,'The extra private-alerts paragraph is removed');
 });
 for(const width of [320,390,1180])for(const theme of ['light','dark'])for(const route of ['/privacy.html','/terms.html','/legal/terms-2026-11-05.html'])await test(`Legal glass remains pinned at ${width}-${theme}-${route}`,async()=>{
  await viewport(width,844);await load(route,theme);await evaluate('document.fonts.ready.then(()=>true)');
  await evaluate('scrollTo({top:650,behavior:"instant"})');await pause(100);
  const paint=await evaluate("(()=>{const h=document.querySelector('.site-header'),s=getComputedStyle(h),r=h.getBoundingClientRect();return{top:r.top,bottom:r.bottom,position:s.position,color:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter,measured:parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--legal-header-height')),height:r.height,overflow:document.documentElement.scrollWidth>innerWidth,contentsTop:getComputedStyle(document.querySelector('.contents')).top};})()");
  assert.equal(paint.position,'sticky');assert(Math.abs(paint.top)<1,'Legal header stays at the top');assert(paint.blur.includes('blur(10px)'),'Legal header uses shared blur');
  assert.equal(paint.color,theme==='light'?'rgba(255, 255, 255, 0.8)':'rgba(0, 29, 61, 0.82)');assert(Math.abs(paint.measured-paint.height)<1.1,'Header height tracks wrapped mobile links');assert.equal(paint.overflow,false);
  if(width===1180)assert(parseFloat(paint.contentsTop)>paint.height,'Contents sidebar clears the pinned header');
  await evaluate("document.querySelector('.document section:nth-child(3)').scrollIntoView({block:'start',behavior:'instant'})");await pause(100);
  assert(await evaluate("document.querySelector('.document section:nth-child(3)').getBoundingClientRect().top>=document.querySelector('.site-header').getBoundingClientRect().bottom-1"),'Policy anchors clear the pinned bar');
  if(width!==320)await capture(`legal-${route.split('/').at(-1).replace('.html','')}-${width}-${theme}`);
 });
 for(const theme of ['light','dark'])await test(`Legal native accessibility uses solid material in ${theme}`,async()=>{
  await viewport(390,844);await load('/privacy.html',theme);
  for(const [name,value]of [['nativeTransparency','reduced'],['nativeContrast','increased']]){
   await evaluate(`document.documentElement.dataset[${JSON.stringify(name)}]=${JSON.stringify(value)}`);
   const s=await evaluate("(()=>{const s=getComputedStyle(document.querySelector('.site-header'));return{blur:s.backdropFilter||s.webkitBackdropFilter,color:s.backgroundColor}})()");
   assert.equal(s.blur,'none');assert(!s.color.startsWith('rgba('),'Native accessibility receives a solid background');
   await evaluate(`delete document.documentElement.dataset[${JSON.stringify(name)}]`);
  }
 });
 await test('Own-store chat feedback survives message polling and can be retried',async()=>{
  await viewport(390,844);await load('/#/user/dashboard','light',false,{role:'user',selector:card});await open();
  await evaluate("[...document.querySelector('[data-market-detail-actions]').querySelectorAll('button')].find(b=>b.textContent.trim()==='Chat').click()");
  await until("!!document.querySelector('[data-market-peer-error]')",'Own-store chat restriction is explained');
  assert((await evaluate("document.querySelector('[data-market-peer-error]').textContent")).includes('own store'));
  await pause(5300);assert(await evaluate("!!document.querySelector('[data-market-peer-error]')"),'Successful background polling cannot erase a peer access error');
  await evaluate("document.querySelector('[data-market-peer-error] button').click()");await until("!!document.querySelector('[data-market-peer-error]')",'Chat access retry finishes');
  assert.equal(await evaluate("document.querySelector('textarea[aria-label=Message]').disabled"),true,'Unavailable chat cannot accept a misleading draft');
  await capture('chat-own-store-actionable-error');
 });
 await test('A contact without encryption has a distinct setup explanation',async()=>{
  await viewport(390,844);await load('/?visual_chat=missing#/user/dashboard','dark',false,{role:'user',selector:card});await open();
  await evaluate("[...document.querySelector('[data-market-detail-actions]').querySelectorAll('button')].find(b=>b.textContent.trim()==='Chat').click()");
  await until("document.body.innerText.includes('This contact has not enabled encrypted messages yet.')",'Missing peer keys are explained');
  assert.equal(await evaluate("!!document.querySelector('[data-market-peer-error]')"),false);await capture('chat-peer-encryption-needed');
 });
};
