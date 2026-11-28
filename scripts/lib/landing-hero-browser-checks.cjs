/** Public welcome colors, readable glass, bounded background dust and usable CTA. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const contrast=(a,b)=>{const luminance=s=>s.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
 const ready=async(width,theme)=>{await viewport(width,900);await load('/#/',theme,false,{selector:'.landing-peak-hero'});await until("document.querySelector('.landing-peak-image')?.naturalWidth>0",'The welcome portrait loads');await evaluate('document.fonts.ready.then(()=>true)');};
 for(const width of [320,390,675,1024,1440])for(const theme of ['light','dark']){
  await test(`Welcome diagonal and translucent navigation remain readable at ${width}-${theme}`,async()=>{
   await ready(width,theme);
   const s=await evaluate("(()=>{const h=document.querySelector('.landing-peak-hero'),c=h.querySelector('.landing-peak-copy'),a=h.querySelector('.landing-peak-artwork'),hs=getComputedStyle(h),p=getComputedStyle(c.querySelector('p')),as=getComputedStyle(a,'::before'),d=h.querySelector('[data-wind-dust=hero]'),dr=d.getBoundingClientRect(),hr=h.getBoundingClientRect();return{background:hs.backgroundColor,art:hs.getPropertyValue('--pv-hero-art-surface').trim(),ink:p.color,heading:getComputedStyle(c.querySelector('h1')).color,copyBottom:c.getBoundingClientRect().bottom,cutTop:a.getBoundingClientRect().top+parseFloat(as.top),desktopSplit:getComputedStyle(h,'::before').display!=='none',dustBehind:parseInt(getComputedStyle(d).zIndex)<0,dustHidden:getComputedStyle(d).display==='none',dustWidth:dr.width,heroWidth:hr.width,heroTextMotion:h.querySelectorAll('.public-scroll-item').length,overflow:document.documentElement.scrollWidth>innerWidth};})()");
   assert.equal(s.background,theme==='dark'?'rgb(0, 29, 61)':'rgb(255, 255, 255)');assert.equal(s.art,theme==='dark'?'#ffd60a':'#003566');
   assert(contrast(s.ink,s.background)>=4.5&&contrast(s.heading,s.background)>=3,'Copy retains readable contrast');
   assert(!s.overflow&&s.dustBehind&&(s.dustHidden||Math.abs(s.dustWidth-s.heroWidth)<1),'Dust spans the viewport behind the foreground');
   assert.equal(s.heroTextMotion,0,'Greeting and portrait retain their static scroll behavior');
   const fade=await evaluate(`({
    portrait: getComputedStyle(document.querySelector('.landing-peak-scene')).maskImage,
    brandCard: getComputedStyle(document.querySelector('.landing-peak-brand-card')).maskImage,
   })`);
   assert.match(fade.portrait,/^linear-gradient\(.*78%.*100%\)$/,'The welcome portrait fades into the panel at its lower edge');
   assert.equal(fade.brandCard,'none','The portrait fade leaves the brand card clear');
   if(width<1024)assert(!s.desktopSplit&&s.cutTop>=s.copyBottom,'The mobile diagonal begins below the copy and CTA');else assert(s.desktopSplit);
   await capture(`welcome-diagonal-${width}-${theme}`);
   if(width<1024){
    await evaluate("document.querySelector('.public-header-menu-toggle').click()");
    await until("document.getElementById('public-header').dataset.menuOpen==='true'",'Compact menu opens');
    assert(await evaluate("(()=>{const h=document.getElementById('public-header'),account=h.querySelector('.public-header-account').getBoundingClientRect(),links=[...h.querySelectorAll('.public-header-discovery :is(a,button),.public-header-support :is(a,button)')].map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height);return links.length>=7&&links.every(r=>r.bottom<=account.top+1)&&!links.some((a,i)=>links.some((b,j)=>j>i&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));})()"),'Glass retains separate, non-overlapping navigation and account rows');
    await evaluate("document.querySelector('.public-header-menu-toggle').click()");
    await until("document.getElementById('public-header').dataset.menuOpen==='false'",'Compact menu closes');
   }
   await evaluate('scrollTo({top:420,behavior:"instant"})');await pause(50);
   const header=await evaluate("(()=>{const h=document.getElementById('public-header'),s=getComputedStyle(h);return{background:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter,top:h.getBoundingClientRect().top,scrolled:scrollY>0};})()");
   const alpha=header.background.startsWith('rgba(')?Number(header.background.match(/[\d.]+/g)[3]):1;
   assert(header.scrolled&&Math.abs(header.top)<1&&alpha>=.7&&alpha<.95&&header.blur.includes('blur(10px)'),'The sticky public header shows softly blurred content through a restrained tint');
  });
 }
 for(const width of [390,1440])for(const theme of ['light','dark'])await test(`Welcome portrait stays loaded across repeated scroll returns at ${width}-${theme}`,async()=>{
  await ready(width,theme);
  await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'no-preference'}]});
  await until("document.querySelector('.landing-peak-scene').dataset.motionActive==='true' && document.querySelectorAll('.landing-peak-portrait-part').length===2",'Visible welcome portrait enables movement');
  const pose=await evaluate("(()=>{const scene=document.querySelector('.landing-peak-scene'),base=scene.querySelector('img');return{source:base.currentSrc,count:scene.querySelectorAll('img').length,pose:getComputedStyle(scene).translate,parts:[...scene.querySelectorAll('.landing-peak-portrait-part')].map(part=>{const style=getComputedStyle(part);return{part:part.dataset.portraitPart,sample:style.backgroundImage,mask:style.maskImage,transform:style.transform,state:style.animationPlayState};})}})()");
  assert.equal(pose.count,1,'The welcome portrait uses one accessible image');
  assert.deepEqual(pose.parts.map(part=>part.part),['hair','shirt']);
  assert(pose.parts.every(part=>part.sample.includes(pose.source)&&part.mask.includes('radial-gradient')&&part.state==='running'),'Hair and shirt move using small crops of the loaded portrait');
  await until(`getComputedStyle(document.querySelector('.landing-peak-scene')).translate!==${JSON.stringify(pose.pose)} && [...document.querySelectorAll('.landing-peak-portrait-part')].every((part,index)=>getComputedStyle(part).transform!==${JSON.stringify(pose.parts.map(part=>part.transform))}[index])`,'The portrait floats and its hair and fabric each move');
  await evaluate("(()=>{const i=document.querySelector('.landing-peak-image');window.__pvWelcomeContinuity={image:i,src:i.currentSrc,loads:0,requests:performance.getEntriesByName(i.currentSrc).length};i.addEventListener('load',()=>window.__pvWelcomeContinuity.loads++);return i.decode().then(()=>true);})()");
  for(let cycle=0;cycle<2;cycle++){
   await evaluate('scrollTo({top:1800,behavior:"instant"})');
   await until("document.querySelector('.landing-peak-hero').getBoundingClientRect().bottom<0",'Welcome leaves the viewport');
   await until("['.landing-peak-scene','[data-portrait-part=hair]','[data-portrait-part=shirt]'].every(selector=>getComputedStyle(document.querySelector(selector)).animationPlayState==='paused')",'Portrait motion pauses offscreen');
   await evaluate('scrollTo({top:0,behavior:"instant"})');
   const stable=await evaluate("new Promise(resolve=>{let frames=0,ok=true;const check=()=>{const p=window.__pvWelcomeContinuity,i=document.querySelector('.landing-peak-image'),s=getComputedStyle(i),scene=getComputedStyle(i.closest('.landing-peak-scene'));ok&&=i===p.image&&i.isConnected&&i.complete&&i.naturalWidth>0&&i.currentSrc===p.src&&s.opacity==='1'&&s.visibility==='visible'&&scene.maskImage.includes('78%')&&scene.opacity==='1';if(++frames===8)resolve(ok&&p.loads===0&&performance.getEntriesByName(p.src).length===p.requests);else requestAnimationFrame(check);};requestAnimationFrame(check);})");
   assert(stable,'Returning to welcome keeps the same visible decoded portrait');
  }
  await capture(`welcome-reentry-${width}-${theme}`);
 });
 for(const width of [390,1440])for(const theme of ['light','dark'])await test(`Why Us and company sections retain the shared pinned glass at ${width}-${theme}`,async()=>{
  await viewport(width,900);
  const pinned=async()=>{
   await until("scrollY>100 && Math.abs(document.getElementById('public-header').getBoundingClientRect().top)<1",'The shared titlebar remains pinned');
   const paint=await evaluate("(()=>{const h=document.getElementById('public-header'),s=getComputedStyle(h);return{color:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter,overflow:document.documentElement.scrollWidth>innerWidth};})()");
   const channels=(paint.color.match(/[\d.]+/g)||[]).map(Number);
   assert(channels.length===4&&channels[3]>=.75&&channels[3]<=.9&&paint.blur.includes('blur(10px)')&&!paint.overflow,'Company and Why Us headers share readable glass without horizontal overflow');
  };
  await load('/#/why-us',theme);
  await evaluate('scrollTo({top:600,behavior:"instant"})');await pinned();
  await capture(`why-us-glass-${width}-${theme}`);
  await load('/#/',theme);
  for(const id of ['story-about-us','story-our-vision','story-partner-with-us','story-contact-us']){
   await evaluate(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'start',behavior:'instant'})`);
   await pinned();
  }
  await capture(`company-glass-${width}-${theme}`);
 });
 for(const theme of ['light','dark'])await test(`Welcome dust and CTA animate without repaint loops and remain operable in ${theme}`,async()=>{
  const hook=await command('Page.addScriptToEvaluateOnNewDocument',{source:"window.__pvDustPaintCalls=0;for(const key of ['fill','drawImage']){const original=CanvasRenderingContext2D.prototype[key];CanvasRenderingContext2D.prototype[key]=function(...args){window.__pvDustPaintCalls++;return original.apply(this,args);};}"});
  try{
   await ready(1440,theme);
   await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'no-preference'}]});
   await until("document.querySelector('[data-wind-dust=hero]')?.dataset.paused==='false' && document.querySelector('[data-wind-dust=hero] canvas')?.width>0 && document.querySelector('.landing-peak-hero')?.dataset.motionActive==='true'",'Visible ambient motion starts');await pause(250);
   const state=await evaluate("(()=>{const d=document.querySelector('[data-wind-dust=hero]'),s=getComputedStyle(d),b=document.getElementById('btn-login');return{colors:['--pv-wind-blue','--pv-wind-gold','--pv-wind-sky'].map(k=>s.getPropertyValue(k).trim()),pixels:[...d.querySelectorAll('canvas')].map(c=>c.width*c.height),pointer:s.pointerEvents,behind:parseInt(s.zIndex)<0,width:d.getBoundingClientRect().width,heroWidth:d.parentElement.getBoundingClientRect().width,float:getComputedStyle(b).animationPlayState,sheen:getComputedStyle(b,'::after').animationPlayState,transform:getComputedStyle(d.querySelector('canvas')).transform,paints:window.__pvDustPaintCalls};})()");
   assert.deepEqual(state.colors,theme==='light'?['#2589e6','#6ac3ff','#bce8ff']:['#946000','#ffc300','#fff1aa']);
   assert(state.pixels.length===2&&state.pixels.every(n=>n>0&&n<=900000)&&state.pointer==='none'&&state.behind&&Math.abs(state.width-state.heroWidth)<1);
   assert.equal(state.float,'running');assert.equal(state.sheen,'running');await pause(400);
   const next=await evaluate("({paints:window.__pvDustPaintCalls,transform:getComputedStyle(document.querySelector('[data-wind-dust=hero] canvas')).transform})");
   assert.equal(next.paints,state.paints,'Moving dust reuses cached pixels');assert.notEqual(next.transform,state.transform,'The trail moves across its full-width plane');
   await evaluate("(()=>{const a=document.getElementById('btn-login').getAnimations().find(a=>a.animationName==='landing-glass-reflection');if(a){a.pause();a.currentTime=7500;}return true;})()");
   await capture(`welcome-ambient-${theme}`);
   await evaluate('scrollTo({top:1800,behavior:"instant"})');
   await until("document.querySelector('[data-wind-dust=hero]').dataset.paused==='true' && getComputedStyle(document.getElementById('btn-login')).animationPlayState==='paused'",'Offscreen background motion pauses');
   await evaluate('scrollTo({top:0,behavior:"instant"})');
   await until("document.querySelector('[data-wind-dust=hero]').dataset.paused==='false'",'Visible dust resumes');
   const point=await evaluate("(()=>{const r=document.getElementById('btn-login').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()");
   await command('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await pause(250);
   assert(await evaluate("getComputedStyle(document.getElementById('btn-login')).animationPlayState==='paused' && getComputedStyle(document.getElementById('btn-login')).transform!=='none'"),'Hover steadies the floating button and lifts it');
   await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'reduce'}]});
   await until("getComputedStyle(document.querySelector('[data-wind-dust=hero]')).display==='none' && getComputedStyle(document.getElementById('btn-login')).animationName==='none' && getComputedStyle(document.getElementById('btn-login'),'::after').animationName==='none'",'Reduced motion removes dust, float and reflection');
   await evaluate("document.documentElement.dataset.nativeTransparency='reduced';true");
   assert(await evaluate("getComputedStyle(document.getElementById('public-header')).backgroundColor.startsWith('rgb(') && getComputedStyle(document.getElementById('public-header')).backdropFilter==='none'"),'Reduced transparency restores opaque navigation');
   await evaluate("delete document.documentElement.dataset.nativeTransparency;true");
   const target=await evaluate("(()=>{const r=document.getElementById('btn-login').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};})()");
   await command('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*','https://tile.openstreetmap.org/*','*login-market*.webp']});
   await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...target});await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...target});
   await until("!!document.querySelector('.login-auth-card[data-active-tab=register]')",'The decorated CTA still opens signup');
   await until("document.querySelector('.unified-login')?.dataset.portraitState==='ready' && [...document.querySelectorAll('.login-portrait')].every(i=>i.naturalWidth>0 && i.currentSrc.includes('login-market-new-') && i.currentSrc.endsWith('.png'))",'A failed WebP decode recovers with the matching PNG portrait');
   await capture(`auth-portrait-fallback-${theme}`);
  }finally{
   await command('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*','https://tile.openstreetmap.org/*']});
   await command('Page.removeScriptToEvaluateOnNewDocument',{identifier:hook.identifier});
  }
 });
};
