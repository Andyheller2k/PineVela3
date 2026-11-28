/** Actual public frontend with owned fixtures; no customer session or writes. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const wait=(expression,label)=>until('Boolean('+expression+')',label);
 const motion=async(reduced=false,forced=false)=>command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'},{name:'forced-colors',value:forced?'active':'none'}]});
 const nearbyFixtures=process.env.PINEVELA_NEARBY_UI==='1';
 const mobileFixtures=process.env.PINEVELA_MOBILE_UI==='1';
 for (const [width,theme] of [[1440,'light'],[1024,'dark']]) {
  await test(`Desktop landing header hides its navigation row and restores it on upward scroll at ${width}-${theme}`,async()=>{
   await viewport(width,850);await load('/#/',theme);await motion();
   await wait("document.fonts.status==='loaded' && !!document.querySelector('.public-header-appearance')",'Landing header controls are ready');
   await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
   const header="document.getElementById('public-header')";
   const row=`${header}.querySelector('.public-header-navigation')`;
   const scroll=top=>evaluate(`scrollTo({top:${top},behavior:'instant'})`);
   const read=()=>evaluate(`(()=>{
    const h=${header},search=h.querySelector('.public-header-search').getBoundingClientRect();
    return {height:h.offsetHeight,top:h.getBoundingClientRect().top,searchTop:search.top,
      inset:document.documentElement.style.getPropertyValue('--pv-public-header-height'),
      contentTop:document.getElementById('welcome-section').getBoundingClientRect().top+scrollY};
   })()`);
   const expanded=await read();
   await scroll(360);
   await wait(`${row}.inert && ${row}.offsetHeight<=8`,'Downward scroll collapses the navigation row');
   const collapsed=await read();
   assert(expanded.height-collapsed.height>40,'The pinned header takes up less space');
   assert.equal(collapsed.top,0,'The top row stays pinned');
   assert.equal(collapsed.searchTop,expanded.searchTop,'The search row stays in place');
   assert.equal(collapsed.inset,expanded.inset,'The scroll inset stays stable');
   assert(Math.abs(collapsed.contentTop-expanded.contentTop)<1,'The page content does not shift');
   assert(await evaluate(`['.public-header-brand .pinevela-brand-mark','.public-header-search','.public-header-secondary','.public-header-primary'].every(selector=>{
    const rect=${header}.querySelector(selector).getBoundingClientRect();return rect.top>=0&&rect.bottom<=${header}.offsetHeight&&rect.width>0;
   })`),'The logo, search and account actions stay visible');
   await capture(`desktop-header-collapsed-${width}-${theme}`);
   await scroll(355);await pause(90);
   assert(await evaluate(`${row}.inert`),'A small scroll reversal does not flicker');
   await scroll(270);
   await wait(`!${row}.inert && ${header}.offsetHeight===${expanded.height} && scrollY>100`,'Upward scroll reveals navigation while partway down the page');

   await scroll(420);
   await wait(`${row}.inert`,'Navigation collapses on the next downward scroll');
   await evaluate("document.querySelector('.public-skip-link').focus({preventScroll:true})");
   await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
   await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
   await wait(`!${row}.inert && document.activeElement.classList.contains('public-header-brand')`,'Keyboard focus restores the navigation controls');

   await motion(true);
   await scroll(520);
   await wait(`${row}.inert && ${row}.offsetHeight<=8 && getComputedStyle(${row}).transitionDuration==='0s'`,'Reduced motion makes the collapse immediate');
   await viewport(390,850);
   await wait(`!${row}.inert && ${header}.querySelector('.public-header-menu-toggle').offsetHeight>0`,'Resizing to mobile restores the regular menu');
   await evaluate(`${header}.querySelector('.public-header-menu-toggle').click()`);
   await wait(`${header}.dataset.menuOpen==='true' && ${row}.offsetHeight>0`,'Mobile navigation opens after resizing');
  });
 }
 const scrollPages=[
  {name:'Why Us',route:'/#/why-us',selector:'.why-us-intro',width:1440,theme:'light'},
 ];
 if(process.env.PINEVELA_MARKET_DETAILS_UI==='1') scrollPages.push({
  name:'public marketplace listing',route:'/#/pinemarket/items/fixture-long-service',selector:'[data-market-listing-page]',width:1024,theme:'dark',
 });
 for(const {name,route,selector,width,theme} of scrollPages) await test(`Shared desktop header follows scrolling on ${name}`,async()=>{
  await viewport(width,850);await load(route,theme,false,{selector});await motion();
  await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
  const header="document.getElementById('public-header')";
  const row=`${header}.querySelector('.public-header-navigation')`;
  const scroller="(document.querySelector('.public-catalog-content')??window)";
  const scroll=top=>evaluate(`${scroller}.scrollTo({top:${top},behavior:'instant'})`);
  const read=()=>evaluate(`(()=>{
   const header=${header}, scroller=${scroller}, offset=scroller.scrollTop??window.scrollY;
   return {offset,height:header.offsetHeight,top:header.getBoundingClientRect().top,
    content:document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top+offset};
  })()`);
  const expanded=await read();
  await scroll(340);
  await wait(`${row}.inert && ${row}.offsetHeight<=8`,'The shared navigation row collapses');
  const collapsed=await read();
  assert(collapsed.offset>=96,'The correct scroll area has moved');
  assert(collapsed.height+40<expanded.height,'The links tuck beneath the pinned row');
  assert.equal(collapsed.top,0,'The main header stays pinned');
  assert(Math.abs(collapsed.content-expanded.content)<1,'Collapsing does not move the page content');
  await scroll(collapsed.offset-40);
  await wait(`!${row}.inert && ${header}.offsetHeight===${expanded.height}`,'Scrolling up restores the shared links');
 });
 for(const [route,theme] of [['/privacy.html','light'],['/terms.html','dark']]) await test(`Policy wordmark tucks away on ${route} in ${theme}`,async()=>{
  await viewport(1440,850);await load(route,theme);await motion();
  const brand="document.querySelector('.site-header .brand')";
  const label=`${brand}.querySelector('.pinevela-wordmark')`;
  const opacity=`getComputedStyle(${label}).opacity`;
  const height=await evaluate("document.querySelector('.site-header').offsetHeight");
  assert.equal(await evaluate(opacity),'1');
  await evaluate("scrollTo({top:300,behavior:'instant'})");
  await wait(`${opacity}==='0'`,'The policy wordmark hides on scroll');
  assert(await evaluate(`${brand}.getAttribute('aria-label')==='PineVela home'
   && ${brand}.querySelector('img').getBoundingClientRect().width===38
   && document.querySelector('.site-header').getBoundingClientRect().top===0
   && document.querySelector('.site-header').offsetHeight===${height}`),'The icon and accessible home link stay pinned');
  await evaluate("scrollTo({top:0,behavior:'instant'})");
  await wait(`${opacity}==='1'`,'The policy wordmark returns at the top');
 });
 await test('Welcome types and reveals the subtitle once per tab',async()=>{
  await viewport(390,750);await load('/#/','light');await motion();
  const recording=await command('Page.addScriptToEvaluateOnNewDocument',{source:
   "window.welcomeSteps=[];document.addEventListener('animationstart',({target})=>{if(target.matches('.landing-welcome-letter,.landing-welcome-word'))window.welcomeSteps.push(target.textContent);});"});
  try {
   await evaluate("sessionStorage.removeItem('pinevela:landing-welcome-seen')");
   await command('Page.reload');
   await wait("window.welcomeSteps?.includes('PineVela.')",'The final subtitle word enters');
   assert.deepEqual(await evaluate('window.welcomeSteps'),[
    ...'WelcometoPineVela',
    ...'Find your place. Discover campus sellers. Bring properties, people and services together with PineVela.'.split(' '),
   ]);
   assert.equal(await evaluate("document.getElementById('welcome-title').getAttribute('aria-label')"),'Welcome to PineVela','Heading has a complete accessible name');
   await command('Page.reload');
   await wait("window.welcomeSteps && document.querySelector('.landing-peak-copy:not([data-landing-welcome])')",'The next visit shows the complete welcome immediately');
   assert.deepEqual(await evaluate('window.welcomeSteps'),[],'Reloading in the same tab does not replay the welcome');
  } finally {
   await command('Page.removeScriptToEvaluateOnNewDocument',{identifier:recording.identifier});
  }
 });
 for (const width of [390,1440]) for (const theme of ['light','dark']) {
  await test(`Landing section and footer typewriter at ${width}-${theme}`,async()=>{
   await viewport(width,750);
   const recording = await command('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.landingTypes=new Map();
    document.addEventListener('animationstart',event=>{
      const target=event.target.closest('.landing-typewriter');
      if(event.animationName!=='landing-typewriter-letter'||!target)return;
      if(!window.landingTypes.has(target))window.landingTypes.set(target,[]);
      window.landingTypes.get(target).push(event.target.textContent);
    });
   `});
   try {
   await load('/#/',theme);await motion();await command('Page.reload');
   await wait("document.fonts.status==='loaded' && document.querySelector('#footer-section .landing-typewriter[data-landing-typewriter=waiting]')",'Offscreen footer waits to type');
   await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
   const {root} = await command('DOM.getDocument');
   const {nodeId} = await command('DOM.querySelector',{nodeId:root.nodeId,selector:'#footer-section a[href="/privacy.html"]'});
   const {nodes} = await command('Accessibility.queryAXTree',{nodeId,accessibleName:'Privacy policy',role:'link'});
   assert(nodes.some(node=>node.name?.value==='Privacy policy'),'Footer link has its full accessible name while its letters wait');
   const text = await evaluate(`['#features-section h2','#benefits','#footer-section'].map(group=>
    [...document.querySelectorAll(group+' .landing-typewriter')].map(e=>e.querySelector('[aria-hidden=true]').textContent))`);
   assert.deepEqual(text.map(group=>group.length),[1,8,15]);
   assert.deepEqual(text[0],['Explore PineVela']);
   assert.deepEqual(text[1].filter((_,index)=>[0,1,2,4,6].includes(index)),[
    'A little less effort. A lot more campus life.','Everything feels closer.','Verified Properties','Easy Management','Student Digital Market',
   ]);
   assert.deepEqual(text[2].slice(3),['Company','Why Us?','About Us','Our Vision','Partner with Us','Contact','Privacy policy','Analytics preferences','Device notifications','Terms of service','© 2026 PineVela Hosting Solutions. All rights reserved.','Built for the modern campus.']);

   const center = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
   for (const selector of ['#landing-features-title', '#benefits .landing-section-intro', '#benefits .landing-benefit:nth-child(1)', '#benefits .landing-benefit:nth-child(2)', '#benefits .landing-benefit:nth-child(3)', '#footer-section h5', '#footer-section .pt-6']) {
    await center(selector);
    const enough = `[...document.querySelectorAll(${JSON.stringify(selector+' .landing-typewriter')})].every(el=>window.landingTypes.get(el)?.length>0)`;
    await wait(enough,`Typewriter starts for visible text in ${selector}`);
   }
   const title="document.querySelector('#landing-features-title .landing-typewriter')";
   const heading = await evaluate(`window.landingTypes.get(${title})`);
   assert.equal(heading.join(''),'ExplorePineVela');
   await center('#landing-features-title');await pause(150);
   assert.deepEqual(await evaluate(`window.landingTypes.get(${title})`),heading,'Returning to an entered section does not replay the heading');
   await center('#footer-section h5');
   await evaluate("document.querySelector('#footer-section a[data-analytics-preferences]').focus()");
   assert(await evaluate("(()=>{const link=document.activeElement;return link.hasAttribute('data-analytics-preferences')&&link.getAttribute('href')==='/privacy.html#analytics'&&[...link.querySelectorAll('.landing-typewriter-letter')].every(e=>getComputedStyle(e).visibility==='visible')})()"),'Keyboard focus shows the complete footer link immediately');
   await motion(true);
   await wait("[...document.querySelectorAll('.landing-typewriter-letter')].every(e=>getComputedStyle(e).visibility==='visible' && getComputedStyle(e).animationName==='none')",'Reduced motion reveals all labels immediately');
   assert(await evaluate('document.documentElement.scrollWidth <= innerWidth'),'Typewriter labels keep the viewport width');
   await capture(`typewriter-footer-${width}-${theme}`);
   } finally {
    await command('Page.removeScriptToEvaluateOnNewDocument',{identifier:recording.identifier});
   }
  });
 }
 for(const width of [390,1440])for(const theme of ['light','dark']){
  const scene=`${width}-${theme}`;
  await test(`Welcome copy stays steady and search has pill corners at ${scene}`,async()=>{
   await viewport(width);await load('/#/',theme);await motion();
   await wait("document.querySelector('.landing-peak-page[data-public-scroll]') && document.fonts.status==='loaded'",'Public motion ready');
   const steadyCopy="[...document.querySelectorAll('.landing-peak-copy > :is(h1,p)')].every(el=>!el.matches('.public-scroll-item') && getComputedStyle(el).opacity==='1' && getComputedStyle(el).translate==='none')";
   assert(await evaluate(steadyCopy),'Welcome typography uses its normal layout');
   assert(await evaluate("parseFloat(getComputedStyle(document.querySelector('.public-header-search input')).borderTopLeftRadius)>=22"),'Search corners are pill shaped');
   const wordmark = "document.querySelector('#public-header .pinevela-wordmark')";
   const brandWidth = await evaluate(`${wordmark}.offsetWidth`);
   await evaluate("(()=>{const h=document.querySelector('.landing-peak-copy h1').getBoundingClientRect();const nav=document.querySelector('#public-header').offsetHeight;scrollTo({top:Math.max(38,h.top+scrollY-nav-10),behavior:'instant'});})()");
   await wait(`getComputedStyle(${wordmark}).opacity==='0'`,'Scrolled wordmark folds');
   assert(await evaluate(steadyCopy),'Welcome typography remains opaque during scrolling');
   assert.equal(await evaluate(`${wordmark}.offsetWidth`),brandWidth,'Folding the wordmark keeps the header grid in place');
   await evaluate("scrollTo({top:0,behavior:'instant'})");
   await wait(`getComputedStyle(${wordmark}).opacity==='1' && ${steadyCopy}`,'Reverse scroll restores the header wordmark');
   await capture(`landing-${scene}`);
  });
  await test(`Carousel glides in once and the benefit cards fade at ${scene}`,async()=>{
   await viewport(width,width<640?705:780);await load('/#/',theme);await motion();
   const carousel='.landing-feature-stage',benefit='#benefits .landing-benefit';
   const scrollToEdge=(selector,edge)=>evaluate(`(()=>{
    const frame=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    const inset=document.getElementById('public-header').offsetHeight;
    const visible=frame.height*.3;
    const top=${edge==='enter'}?frame.top-innerHeight+visible:frame.bottom-inset-visible;
    scrollTo({top:top+scrollY,behavior:'instant'});
   })()`);
   const center=selector=>evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
   const record=await command('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.carouselEntrances=[];
    document.addEventListener('animationstart',event=>{
     if(event.animationName!=='landing-feature-assemble')return;
     const style=getComputedStyle(event.target);
     const matrix=new DOMMatrix(style.transform);
     window.carouselEntrances.push({position:event.target.dataset.position,x:matrix.m41,y:matrix.m42,duration:style.animationDuration});
    });
   `});
   try {
    await command('Page.reload');
    await wait("window.carouselEntrances && document.fonts.status==='loaded' && document.querySelector('.landing-feature-stage[data-landing-carousel=waiting]')",'Below-fold carousel waits for its first view');
    await scrollToEdge(carousel,'enter');
    await wait('window.carouselEntrances.length===3','All three cards start their entrance');
    const entered=await evaluate('Object.fromEntries(window.carouselEntrances.map(card=>[card.position,card]))');
    assert(entered.previous.x<-8&&entered.next.x>8&&entered.active.y>8,'Side cards approach from opposite edges and the center rises');
    assert(Object.values(entered).every(card=>card.duration==='1.2s'),'The entrance uses the full glide duration');
    await center(carousel);
    await wait("document.querySelector('.landing-feature-stage:not([data-landing-carousel])')",'The entrance completes and releases its animation');
   } finally {
    await command('Page.removeScriptToEvaluateOnNewDocument',{identifier:record.identifier});
   }
   const featureControl="document.querySelector('.landing-feature-card[data-position=active] button')";
   assert.equal(await evaluate(`getComputedStyle(${featureControl}).pointerEvents`),'auto','The assembled carousel accepts taps');
   const heartbeat="document.querySelector('.landing-feature-heartbeat')";
   const trace=`${heartbeat}.querySelector('.landing-feature-heartbeat-track')`;
   await wait("document.querySelector('.landing-feature-stage').dataset.motionActive==='true'",'Visible carousel runs ambient motion');
   assert(await evaluate("[...document.querySelectorAll('.landing-feature-card')].every(card=>{const style=getComputedStyle(card);return style.animationName==='landing-feature-float'&&style.animationPlayState==='running'})"),'All three cards float after assembly');
   const accents=await evaluate(`(()=>{
    const heartbeat=${heartbeat}, rect=heartbeat.getBoundingClientRect();
    const track=${trace}, style=getComputedStyle(track), beat=track.firstElementChild;
    const flow=track.getAnimations().find(animation=>animation.animationName==='landing-feature-heartbeat-flow');
    const cards=[...document.querySelectorAll('.landing-feature-card')];
    return {left:rect.left,right:rect.right,viewport:innerWidth,color:getComputedStyle(beat).backgroundColor,
     pointer:getComputedStyle(heartbeat).pointerEvents,animation:style.animationName,playState:style.animationPlayState,
     repeat:style.animationIterationCount,timing:style.animationTimingFunction,
     trackWidth:track.getBoundingClientRect().width,tileWidth:beat.getBoundingClientRect().width,
     keyframes:flow?.effect.getKeyframes().map(keyframe=>keyframe.offset),
     glows:cards.filter(card=>getComputedStyle(card).boxShadow.includes('0px 0px 16px')).map(card=>card.dataset.position)};
   })()`);
   assert(Math.abs(accents.left)<1&&Math.abs(accents.right-accents.viewport)<1&&accents.pointer==='none','Heartbeat reaches the screen edges behind the cards');
   assert.equal(accents.animation,'landing-feature-heartbeat-flow');
   assert.equal(accents.color,theme==='dark'?'rgb(255, 214, 10)':'rgb(36, 87, 128)');
   assert(accents.trackWidth+1>=accents.viewport+accents.tileWidth,'The full screen stays covered while the trace moves');
   assert.deepEqual([accents.playState,accents.repeat,accents.timing,accents.keyframes],['running','infinite','linear',[0,1]],'The trace loops without a hold between beats');
   assert.deepEqual(accents.glows,['active'],'Only the selected card has a colored halo');
   await scrollToEdge(carousel,'leave');
   await pause(120);
   const steadyCarousel="[...document.querySelectorAll('.landing-feature-card')].every(card=>!card.matches('.public-scroll-item') && getComputedStyle(card).opacity==='1') && !document.querySelector('[data-landing-carousel]')";
   assert(await evaluate(steadyCarousel),'The cards keep their layout on exit');
   await center('#benefits');
   await wait(`getComputedStyle(${trace}).animationPlayState==='paused' && [...document.querySelectorAll('.landing-feature-card')].every(card=>getComputedStyle(card).animationPlayState==='paused')`,'Heartbeat and all card floats pause offscreen');
   await center(carousel);
   await pause(120);
   assert(await evaluate(`${steadyCarousel} && window.carouselEntrances.length===3`),'Returning to the carousel keeps it assembled');
   assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),'The carousel adds no horizontal scrolling');
   const alpha=`Number(getComputedStyle(document.querySelector(${JSON.stringify(benefit)})).opacity)`;
   await scrollToEdge(benefit,'enter');
   await wait(`${alpha}>.15 && ${alpha}<.95`,'Benefit gently fades as it enters');
   await center(benefit);
   await wait(`${alpha}===1`,'Benefit remains fully readable in view');
   await scrollToEdge(benefit,'leave');
   await wait(`${alpha}>.15 && ${alpha}<.95`,'Benefit gently fades out');
   assert(await evaluate("getComputedStyle(document.querySelector('#benefits')).opacity==='1'"),'The outer glass panel keeps its appearance');
  });
  await test(`Story layout and next-picture handoff at ${scene}`,async()=>{
   await evaluate("document.querySelector('.company-image-card').scrollIntoView({block:'center',behavior:'instant'})");
   await wait("document.querySelector('.company-image-card img').complete && document.querySelector('.company-image-card img').naturalWidth>0",'Story image loads');
   const geometry=await evaluate("(()=>{const a=document.querySelector('.company-image-card'),b=a.closest('.company-chapter').nextElementSibling.querySelector('.company-image-card, .company-copy'),raw=e=>e.getBoundingClientRect().top-(parseFloat(e.style.getPropertyValue('--scroll-y'))||0)+scrollY;return {first:raw(a),next:raw(b),height:innerHeight,header:document.querySelector('#public-header').getBoundingClientRect().height}})()");
   const hold=width<=640?geometry.first-geometry.header-24:Math.max(geometry.first+100,geometry.next-geometry.height-60);
   await evaluate(`scrollTo({top:${hold},behavior:'instant'})`);
   await wait("Math.abs(parseFloat(document.querySelector('.company-image-card').style.getPropertyValue('--scroll-x')))<.5",'Picture settles into its column');
   if(width>640){
    await wait("parseFloat(document.querySelector('.company-image-card').style.getPropertyValue('--scroll-y'))>10",'Wide-layout picture remains beside its scrolling text');
    const top=await evaluate("document.querySelector('.company-image-card').getBoundingClientRect().top");
    assert(Math.abs(top-geometry.header-24)<2,'The held image stays below the header');
   }else{
    assert(await evaluate("(()=>{const a=document.querySelector('.company-image-card'),b=a.closest('.company-chapter').querySelector('.company-copy');return parseFloat(a.style.getPropertyValue('--scroll-y'))===0 && a.getBoundingClientRect().bottom<=b.getBoundingClientRect().top;})()"),'Stacked picture keeps its space above the text');
   }
   assert(await evaluate("[...document.querySelectorAll('.public-scroll-story, .public-catalog-controls')].every(e=>getComputedStyle(e).filter==='none' && getComputedStyle(e).opacity==='1')"),'Story panels and catalog controls stay sharp and opaque');
   assert(await evaluate("!document.querySelector('.company-copy .public-scroll-item')"),'Each story text column is a single scene');
   await capture(`story-${scene}`);
   await evaluate(`scrollTo({top:${geometry.next-geometry.header-30},behavior:'instant'})`);
   await wait("parseFloat(document.querySelector('.company-image-card').style.getPropertyValue('--scroll-x')) < -100",'Old picture retreats only as its successor arrives');
   await evaluate(`scrollTo({top:${hold},behavior:'instant'})`);
   await wait("Math.abs(parseFloat(document.querySelector('.company-image-card').style.getPropertyValue('--scroll-x')))<.5",'Reverse scrolling brings the same picture back');
   assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),'Held pictures never add horizontal overflow');
  });
  await test(`Both catalogs loop, fade and pause with real cards at ${scene}`,async()=>{
   for(const label of ['PineMarket','PineResidence']){
    const selector=`[aria-label="${label} listings"]`;
    const listing=`document.querySelector(${JSON.stringify(selector+' :is([data-listing-id],[data-residence-id])')})`;
    const section=label==='PineMarket'?'pinemarket-section':'hostels-section';
    await evaluate(`document.getElementById(${JSON.stringify(section)}).scrollIntoView({block:'start',behavior:'instant'})`);
    const rail=`document.querySelector(${JSON.stringify(selector)})?.closest('[data-public-catalog-rail]')`;
    await wait(`${rail}?.style.getPropertyValue('--catalog-width')`,'Catalog loads and sizes its rail when reached');
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
    await wait(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).animationPlayState==='running'`,'Visible catalog plays');
    const vertical=`getComputedStyle(${listing}).translate`;
    const beforeRise=await evaluate(vertical);
    assert(await evaluate(`getComputedStyle(${listing}).animationName==='public-catalog-bob' && getComputedStyle(${listing}).animationPlayState==='running'`),'Visible listings bob gently');
    const before=await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`);
    await pause(350);
    const after=await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`);
    assert.notEqual(before,after,'Catalog has slow horizontal travel');
    assert.notEqual(await evaluate(vertical),beforeRise,'The listing also moves vertically');
    assert(await evaluate(`(()=>{const cards=[...document.querySelectorAll(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})].map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);return cards.every((r,i)=>!i||r.left-cards[i-1].right>=13);})()`),'Loop spacing keeps every card separate, including narrow phones');
    assert(await evaluate(`(()=>{const rail=document.querySelector(${JSON.stringify(selector)}).closest('[data-public-catalog-rail]'),width=parseFloat(rail.style.getPropertyValue('--catalog-width')),end=parseFloat(rail.style.getPropertyValue('--catalog-loop-end')),duration=parseFloat(rail.style.getPropertyValue('--catalog-duration'));return (width+14-end)/(duration/1000)<=22.01;})()`),'The loop stays slow as the number of listings grows');
    assert(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).maskImage.includes('linear-gradient')`),'Catalog edges fade with no blur');
    const cardIds=await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector+' :is([data-listing-id],[data-residence-id])')})].map(card=>card.dataset.listingId||card.dataset.residenceId)`);
    const expectedCount=label==='PineMarket'&&mobileFixtures&&!nearbyFixtures?4:3;
    assert.equal(cardIds.length,expectedCount,'All fixture cards are present');
    assert.equal(new Set(cardIds).size,expectedCount,'Each fixture card is rendered exactly once');
    const point=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await wait(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).animationPlayState==='paused'`,'Hover stops catalog travel');
    assert.equal(await evaluate(`getComputedStyle(${listing}).animationPlayState`),'paused','Hover also pauses the vertical drift');
    const stopped=await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`);await pause(200);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`),stopped,'Paused cards stay still');
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await wait(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).animationPlayState==='running'`,'Moving away resumes catalog travel');
    if(label==='PineMarket'){
     const listings=await evaluate(`[...document.querySelectorAll(${JSON.stringify(selector+' [data-listing-id]')})].map(card=>({
      kind:card.dataset.marketKind,height:card.offsetHeight,
      footerGap:card.querySelector('.market-card-footer').offsetTop-card.firstElementChild.offsetHeight
     }))`);
     assert(listings.every(card=>card.height<(width<640?270:300)&&card.footerGap<10),'Items and services keep the action close to their content');
     if(nearbyFixtures||mobileFixtures) assert.deepEqual([...new Set(listings.map(card=>card.kind))].sort(),['item','service']);
    }
    assert(await evaluate("!document.querySelector('button[aria-label*=carousel]')"),'No carousel pause buttons are added');
    await capture(`catalog-${label}-${scene}`);
   }
  });
  await test(`Reduced motion and forced colors at ${scene}`,async()=>{
   await motion(true);await pause(100);
   assert(await evaluate("[...document.querySelectorAll('.public-scroll-item')].every(e=>getComputedStyle(e).translate==='none')"),'Reduced motion keeps scroll scenes steady');
   assert(await evaluate("[...document.querySelectorAll('[data-catalog-orbit-card]')].every(e=>getComputedStyle(e).animationName==='none')"),'Reduced motion shows static catalog rows');
   assert(await evaluate("[...document.querySelectorAll('.landing-feature-card,.landing-benefit,.landing-welcome-letter,.landing-welcome-word')].every(e=>getComputedStyle(e).opacity==='1')"),'Reduced motion keeps the content fully visible');
   assert(await evaluate("[...document.querySelectorAll('.public-catalog-track :is([data-listing-id],[data-residence-id])')].every(e=>getComputedStyle(e).animationName==='none')"),'Reduced motion stops vertical listing travel');
   assert(await evaluate("[...document.querySelectorAll('.landing-feature-card')].every(card=>getComputedStyle(card).animationName==='none') && getComputedStyle(document.querySelector('.landing-feature-heartbeat-track')).animationName==='none' && getComputedStyle(document.querySelector('.landing-peak-portrait-overlay')).display==='none'"),'Reduced motion keeps the carousel and portrait steady');
   await motion(false,true);await pause(100);
   assert(await evaluate("[...document.querySelectorAll('[data-catalog-orbit-card]')].every(e=>getComputedStyle(e).animationName==='none')"),'Forced colors also stop automatic motion');
   await motion();
  });
  await test(`Signup portrait stays fixed while fields scroll at ${scene}`,async()=>{
   await viewport(width,650);await load('/#/login?mode=register',theme,false,{selector:'.unified-login'});await motion();
   const art=width<1024?'.mobile-login-photo':'.login-feature-card';
   await wait(`document.querySelector(${JSON.stringify(art)})?.classList.contains('public-scroll-item')`,'Login artwork attaches');
   await wait("document.querySelector('.login-auth-card').scrollHeight>document.querySelector('.login-auth-card').clientHeight+10",'A short viewport exercises actual form scrolling');
   // Enabling normal motion also starts the existing entry animation. Measure
   // scrolling after that entrance, so the comparison isolates scroll drift.
   await wait("document.fonts.status==='loaded' && document.querySelector('.login-auth-card').getAnimations().every(a=>a.playState!=='running')",'Login entrance and fonts settle before the scroll comparison');
   const layout=`(()=>{const card=document.querySelector('.login-auth-card'),portrait=document.querySelector(${JSON.stringify(art)});return [card,portrait].map(e=>e.getBoundingClientRect().toJSON());})()`;
   const before=await evaluate(layout);
   await evaluate("(()=>{const card=document.querySelector('.login-auth-card');card.scrollTop=card.scrollHeight;card.dispatchEvent(new Event('scroll'));})()");
   await wait("document.querySelector('.login-auth-card').scrollTop>10",'Signup contents scrolled');
   await pause(100);
   const after=await evaluate(layout);
   for(const key of ['top','left','width','height'])for(const index of [0,1])
    assert(Math.abs(before[index][key]-after[index][key])<1,'Form frame and portrait geometry stay stable: '+key);
   assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),'Login has no horizontal overflow');
   await capture(`login-scroll-${scene}`);
  });
 }
 await test('Landing navigation scrolls to and focuses its section',async()=>{
  await viewport(1440);await load('/#/','light');await motion();
  await wait("document.fonts.status==='loaded'",'Navigation fonts are ready');
  await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
  const section="document.getElementById('story-about-us')";
  const point=await evaluate(`(()=>{
    window.sectionScrollSamples=[];
    window.addEventListener('scroll',()=>window.sectionScrollSamples.push(scrollY),{passive:true});
    const button=[...document.querySelectorAll('.public-header-discovery button')].find(button=>button.textContent==='About Us');
    const rect=button.getBoundingClientRect();
    return {x:rect.x+rect.width/2,y:rect.y+rect.height/2};
  })()`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
  await wait(`Math.abs(${section}.getBoundingClientRect().top-parseFloat(getComputedStyle(${section}).scrollMarginTop))<3 && document.activeElement.id==='title-about-us'`,'Section stops below the header and keeps keyboard focus');
  assert(await evaluate('window.sectionScrollSamples.some(y=>y>15&&y<scrollY-15)'),'Smooth scroll visits intermediate positions');
 });
 for(const theme of ['light','dark'])await test(`Desktop section sidebar and reversible progress in ${theme} mode`,async()=>{
  await viewport(1440);await load('/#/',theme);
  await wait("document.fonts.status==='loaded'",'Sidebar fonts are ready');
  await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
  const nav="document.querySelector('.landing-section-nav')";
  const toggle=`${nav}.querySelector('.landing-section-nav-toggle')`;
  const current=`${nav}.querySelector('[aria-current=location]')`;
  const fill=`${nav}.querySelector('.landing-section-nav-fill')`;
  const progress=`new DOMMatrix(getComputedStyle(${fill}).transform).m22`;
  const color=theme==='dark'?'rgb(255, 214, 10)':'rgb(36, 87, 128)';
  assert.equal(await evaluate(`getComputedStyle(${nav}).backgroundColor`),theme==='dark'?'rgba(0, 53, 102, 0.88)':'rgba(255, 255, 255, 0.8)');
  const stops=[
   ['Welcome','welcome-section'],['Explore PineVela','features-section'],
   ['Market & Residences','catalogs-section'],['Everything feels closer','benefits'],
   ['About Us','story-about-us'],['Our Vision','story-our-vision'],
   ['Partner with Us','story-partner-with-us'],['Contact Us','story-contact-us'],
   ['Why choose PineVela?','why-us-section'],['Footer','footer-section'],
  ];
  assert(await evaluate(`(()=>{
   const rect=${nav}.getBoundingClientRect();
   const header=document.getElementById('public-header').getBoundingClientRect();
   return rect.width<=50&&rect.right<=innerWidth&&rect.top>=header.bottom&&rect.bottom<=innerHeight
    && getComputedStyle(${nav}).backdropFilter.includes('blur(')
    && getComputedStyle(${nav}.querySelector('.landing-section-nav-label')).visibility==='hidden';
  })()`),'Collapsed glass sidebar fits beside the page and below the header');
  assert.deepEqual(await evaluate(`[...${nav}.querySelectorAll('li button')].map(button=>button.getAttribute('aria-label'))`),stops.map(([label])=>label));
  await motion();
  await evaluate(`${toggle}.click()`);
  await wait(`${toggle}.getAttribute('aria-expanded')==='true' && ${nav}.offsetWidth>=190`,'Sidebar expands smoothly');
  assert(await evaluate(`[...${nav}.querySelectorAll('.landing-section-nav-label')].every(label=>getComputedStyle(label).visibility==='visible'&&label.scrollWidth<=label.clientWidth)`),'All section names fit once expanded');
  assert.equal(await evaluate(`getComputedStyle(${current}.querySelector('.landing-section-nav-label')).backgroundColor`),color);

  await motion(true);
  const positions=[];
  for(const [label,id] of stops){
   const section=`document.getElementById(${JSON.stringify(id)})`;
   const point=`${nav}.querySelector(${JSON.stringify(`button[aria-label="${label}"]`)})`;
   const position=await evaluate(`(()=>{
    const rect=${point}.getBoundingClientRect();
    const x=rect.left+rect.width-16,y=(rect.top+rect.bottom)/2;
    return {x,y,hittable:${point}.contains(document.elementFromPoint(x,y))};
   })()`);
   assert(position.hittable,`The ${label} point is clickable`);
   const {x,y}=position;
   await command('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
   await command('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
   await wait(`${current}===${point} && ${section}.contains(document.activeElement)`,`Select and focus ${label}`);
   assert(await evaluate(`(()=>{
    const rect=${section}.getBoundingClientRect();
    return rect.bottom>document.getElementById('public-header').getBoundingClientRect().bottom&&rect.top<innerHeight;
   })()`),`${label} is visible after the jump`);
   positions.push(await evaluate('scrollY'));
   if(label==='Explore PineVela')await capture(`landing-sidebar-${theme}`);
  }
  assert(positions.every((position,index)=>index===0||position>positions[index-1]),'Every desktop stop has a distinct scroll position');
  assert.equal(await evaluate(progress),1,'The fill reaches the footer dot');
  assert.equal(await evaluate(`getComputedStyle(${current}.querySelector('.landing-section-nav-dot')).backgroundColor`),color);
  assert(await evaluate(`getComputedStyle(${fill}).backgroundImage.includes(${JSON.stringify(color)})`),'Progress matches the active dot color');

  const midpoint=(positions[positions.length-2]+positions[positions.length-1])/2;
  await evaluate(`scrollTo({top:${midpoint},behavior:'instant'})`);
  await wait(`${current}.getAttribute('aria-label')==='Why choose PineVela?' && ${progress}>.9 && ${progress}<1`,'Progress drains with reverse scrolling');
  await evaluate("scrollTo({top:0,behavior:'instant'})");
  await wait(`${current}.getAttribute('aria-label')==='Welcome' && ${progress}===0`,'Progress empties at the top');

  await evaluate(`${toggle}.focus()`);
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.equal(await evaluate(`${toggle}.getAttribute('aria-expanded')`),'false');
  await viewport(390,844);
  await wait(`getComputedStyle(${nav}).display==='none' && ${fill}.style.transform===''`,'Phone layouts hide the sidebar and stop tracking');
  assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),'Phone layouts retain their original width');
 });
 await test('FAQ answer opens and closes with native disclosure motion',async()=>{
  await viewport(390);await load('/#/faq?from=/','light',false,{selector:'.faq-disclosure'});await motion();
  const row="document.querySelector('.faq-disclosure')";
  if (!await evaluate("CSS.supports('interpolate-size: allow-keywords') && CSS.supports('selector(details::details-content)')")) {
   await evaluate(`${row}.querySelector('summary').click()`);
   assert(await evaluate(`${row}.open && getComputedStyle(${row}.querySelector('p')).animationName==='faq-answer-in'`),'Older browsers use the disclosure fade');
   return;
  }
  const height=`parseFloat(getComputedStyle(${row},'::details-content').blockSize)`;
  assert.equal(await evaluate(height),0,'Closed answer reserves no space');
  await evaluate(`${row}.querySelector('summary').click()`);
  await wait(`${row}.open && ${height}>0 && ${height}<${row}.querySelector('p').offsetHeight`,'Opening passes through an intermediate height');
  const full=await evaluate(`${row}.querySelector('p').offsetHeight`);
  await wait(`${height}>=${full-1}`,'The full answer fits when expanded');
  await evaluate(`${row}.querySelector('summary').click()`);
  await wait(`!${row}.open && ${height}>0 && ${height}<${full}`,'Closing collapses smoothly');
  await wait(`${height}===0`,'Closed answer returns to its original height');
 });
 for (const width of [390,1440]) await test(`Residence details slide and restore focus at ${width}px`,async()=>{
  await viewport(width);await load('/#/pineresidence','dark',false,{selector:'[data-residence-id]'});await motion();
  const panel="document.querySelector('dialog[aria-label=\"Hostel Accommodation Details\"] > div')";
  const axis=width<640?'m42':'m41';
  const opposite=width<640?'m41':'m42';
  const offset=`new DOMMatrix(getComputedStyle(${panel}).transform)`;
  await evaluate("(()=>{const button=document.querySelector('[data-residence-id] button');button.focus();button.click();})()");
  await wait(`${panel} && ${offset}.${axis}>1 && Math.abs(${offset}.${opposite})<1`,'Panel enters along the viewport-specific axis');
  await wait(`Math.abs(${offset}.${axis})<.5`,'Panel settles in its original position');
  await evaluate(`${panel}.querySelector('[aria-label="Close dialog"]').click()`);
  await wait(`${panel} && ${offset}.${axis}>1`,'Panel slides back when dismissed');
  await wait(`!${panel}`,'Native dialog closes after its exit');
  assert(await evaluate("document.activeElement===document.querySelector('[data-residence-id] button')"),'Closing restores focus to the card action');
 });
 await test('Keyboard focus immediately clears scroll movement',async()=>{
  await viewport(1440);await load('/#/','light');await motion();
  await evaluate("document.querySelector('.why-us-primary').focus({preventScroll:true})");
  await wait("parseFloat(document.querySelector('.why-us-primary').style.getPropertyValue('--scroll-y'))===0",'Focused action stays in its original position');
 });
};
