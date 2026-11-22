/** Actual public frontend with owned fixtures; no customer session or writes. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const wait=(expression,label)=>until('Boolean('+expression+')',label);
 const motion=async(reduced=false,forced=false)=>command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'},{name:'forced-colors',value:forced?'active':'none'}]});
 for(const width of [390,1440])for(const theme of ['light','dark']){
  const scene=`${width}-${theme}`;
  await test(`Welcome stays still and search has pill corners at ${scene}`,async()=>{
   await viewport(width);await load('/#/',theme);await motion();
   await wait("document.querySelector('.landing-peak-page[data-public-scroll]') && document.fonts.status==='loaded'",'Public motion ready');
   assert(await evaluate("!document.querySelector('.landing-peak-hero .public-scroll-item')"),'Welcome artwork, greeting and labels have no scroll effect');
   assert(await evaluate("parseFloat(getComputedStyle(document.querySelector('.public-header-search input')).borderTopLeftRadius)>=22"),'Search corners are pill shaped');
   await capture(`landing-${scene}`);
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
   assert(await evaluate("[...document.querySelectorAll('.public-scroll-item')].every(e=>getComputedStyle(e).filter==='none' && getComputedStyle(e).opacity==='1')"),'Scroll movement never blurs or fades content');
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
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
    await wait(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).animationPlayState==='running'`,'Visible catalog plays');
    const before=await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`);
    await pause(350);
    const after=await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`);
    assert.notEqual(before,after,'Catalog has slow horizontal travel');
    assert(await evaluate(`(()=>{const cards=[...document.querySelectorAll(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})].map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);return cards.every((r,i)=>!i||r.left-cards[i-1].right>=13);})()`),'Loop spacing keeps every card separate, including narrow phones');
    assert(await evaluate(`(()=>{const rail=document.querySelector(${JSON.stringify(selector)}).closest('[data-public-catalog-rail]'),width=parseFloat(rail.style.getPropertyValue('--catalog-width')),end=parseFloat(rail.style.getPropertyValue('--catalog-loop-end')),duration=parseFloat(rail.style.getPropertyValue('--catalog-duration'));return (width+14-end)/(duration/1000)<=22.01;})()`),'The loop stays slow as the number of listings grows');
    assert(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).maskImage.includes('linear-gradient')`),'Catalog edges fade with no blur');
    assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(selector+' > [data-catalog-orbit-card]')}).length`),3,'Each fixture card is rendered exactly once');
    const point=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',...point});
    await wait(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).animationPlayState==='paused'`,'Hover stops catalog travel');
    const stopped=await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`);await pause(200);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).transform`),stopped,'Paused cards stay still');
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
    await wait(`getComputedStyle(document.querySelector(${JSON.stringify(selector+' > [data-catalog-orbit-card]')})).animationPlayState==='running'`,'Moving away resumes catalog travel');
    assert(await evaluate("!document.querySelector('button[aria-label*=carousel]')"),'No carousel pause buttons are added');
    await capture(`catalog-${label}-${scene}`);
   }
  });
  await test(`Reduced motion and forced colors at ${scene}`,async()=>{
   await motion(true);await pause(100);
   assert(await evaluate("[...document.querySelectorAll('.public-scroll-item')].every(e=>getComputedStyle(e).translate==='none')"),'Reduced motion keeps scroll scenes steady');
   assert(await evaluate("[...document.querySelectorAll('[data-catalog-orbit-card]')].every(e=>getComputedStyle(e).animationName==='none')"),'Reduced motion shows static catalog rows');
   await motion(false,true);await pause(100);
   assert(await evaluate("[...document.querySelectorAll('[data-catalog-orbit-card]')].every(e=>getComputedStyle(e).animationName==='none')"),'Forced colors also stop automatic motion');
   await motion();
  });
  await test(`Login artwork moves directly while fields stay steady at ${scene}`,async()=>{
   await viewport(width,650);await load('/#/login?mode=register',theme,false,{selector:'.unified-login'});await motion();
   const art=width<1024?'.mobile-login-photo':'.login-feature-card';
   await wait(`document.querySelector(${JSON.stringify(art)})?.classList.contains('public-scroll-item')`,'Login artwork attaches');
   await wait("document.querySelector('.login-auth-card').scrollHeight>document.querySelector('.login-auth-card').clientHeight+10",'A short viewport exercises actual form scrolling');
   // Enabling normal motion also starts the existing entry animation. Measure
   // scrolling after that entrance, so the comparison isolates scroll drift.
   await wait("document.fonts.status==='loaded' && document.querySelector('.login-auth-card').getAnimations().every(a=>a.playState!=='running')",'Login entrance and fonts settle before the scroll comparison');
   const before=await evaluate(`(()=>{const r=document.querySelector('.login-auth-card').getBoundingClientRect();return {top:r.top,left:r.left,width:r.width,height:r.height,y:parseFloat(document.querySelector(${JSON.stringify(art)}).style.getPropertyValue('--scroll-y'))||0}})()`);
   await evaluate("(()=>{const card=document.querySelector('.login-auth-card');card.scrollTop=card.scrollHeight;card.dispatchEvent(new Event('scroll'));})()");
   await wait(`parseFloat(document.querySelector(${JSON.stringify(art)}).style.getPropertyValue('--scroll-y'))<${before.y-8}`,'Artwork has short, direct travel');
   const after=await evaluate("(()=>{const r=document.querySelector('.login-auth-card').getBoundingClientRect();return {top:r.top,left:r.left,width:r.width,height:r.height}})()");
   for(const key of ['top','left','width','height'])assert(Math.abs(before[key]-after[key])<1,'Form geometry stays stable: '+key);
   assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),'Login has no horizontal overflow');
   await capture(`login-scroll-${scene}`);
  });
 }
 await test('Keyboard focus immediately clears scroll movement',async()=>{
  await viewport(1440);await load('/#/','light');await motion();
  await evaluate("document.querySelector('.why-us-primary').focus({preventScroll:true})");
  await wait("parseFloat(document.querySelector('.why-us-primary').style.getPropertyValue('--scroll-y'))===0",'Focused action stays in its original position');
 });
};
