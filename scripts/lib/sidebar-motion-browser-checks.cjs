/** Measure real flex-layout interpolation, focus and interruption behavior. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const pages=[['user','user/dashboard','user-dashboard-sidebar'],['student','resident/dashboard','resident-dashboard-sidebar'],['manager','manager/dashboard','manager-dashboard-sidebar'],['staff','staff/dashboard','staff-dashboard-sidebar'],['admin','admin/dashboard','admin-dashboard-sidebar']];
 const media=(theme,reduced=false)=>command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:reduced?'reduce':'no-preference'}]});
 const state=()=>evaluate("(()=>{const s=document.querySelector('aside[data-portal-navigation=sidebar]'),m=document.querySelector('main'),r=s.getBoundingClientRect(),mRect=m.getBoundingClientRect(),paint=getComputedStyle(s);return {width:r.width,mainWidth:mRect.width,mainLeft:mRect.left,right:r.right,compact:s.dataset.sidebarCollapsed,background:paint.backgroundColor,blur:paint.backdropFilter||paint.webkitBackdropFilter,focused:document.activeElement===s.querySelector('[data-sidebar-toggle]'),animating:!!s.dataset.sidebarTransitioning,overflow:document.documentElement.scrollWidth>innerWidth,hash:location.hash};})()");
 const glass=(s,theme)=>{assert.equal(s.background,s.compact==='true'&&theme==='light'?'rgba(255, 255, 255, 0.8)':'rgba(0, 29, 61, 0.82)','Both sidebar sizes retain their palette with the shared glass tint');assert(s.blur.includes('blur(10px)'),'Both sidebar sizes share the titlebar blur');};
 const settle=()=>until("!document.querySelector('aside[data-portal-navigation=sidebar]').dataset.sidebarTransitioning",'Sidebar animation finishes');
 const clickAndFreeze=()=>evaluate("new Promise(resolve=>{document.querySelector('aside[data-portal-navigation=sidebar] [data-sidebar-toggle]').click();requestAnimationFrame(()=>{const s=document.querySelector('aside[data-portal-navigation=sidebar]'),a=s.getAnimations().find(a=>a.id==='pinevela-sidebar-resize'),running=a?.playState==='running';if(a){a.pause();a.currentTime=70;}const m=document.querySelector('main'),r=s.getBoundingClientRect(),mr=m.getBoundingClientRect();resolve({running,width:r.width,mainWidth:mr.width,mainLeft:mr.left,right:r.right,focused:document.activeElement===s.querySelector('[data-sidebar-toggle]'),from:a?parseFloat(a.effect.getKeyframes()[0].width):null});});})");
 const play=()=>evaluate("document.querySelector('aside[data-portal-navigation=sidebar]').getAnimations().find(a=>a.id==='pinevela-sidebar-resize').play()");
 const page=async(p,width,theme)=>{
  await viewport(width,900);await load('/#/'+p[1],theme,false,{role:p[0],setup:'resident-active',selector:'#'+p[2]});
  await until("!!document.querySelector('main') && document.querySelector('aside[data-portal-navigation=sidebar]')?.getClientRects().length>0",'Desktop sidebar and content mount');
  await evaluate("document.querySelector('dialog[aria-label=\"Welcome to PineVela\"] [aria-label=\"Close dialog\"]')?.click()");
  await evaluate('document.fonts.ready.then(()=>true)');await pause(100);
  await media(theme);
 };
 for(const width of [1024,1440])for(const theme of ['light','dark'])for(const p of pages){
  await test(`Desktop sidebar contracts and expands with content at ${width}-${theme}-${p[0]}`,async()=>{
   await page(p,width,theme);const full=await state();assert.equal(full.compact,'false');glass(full,theme);
   if(width===1440&&p[0]==='user')await capture(`sidebar-glass-expanded-${theme}`);
   const mid=await clickAndFreeze();assert(mid.running,'The collapse starts a real timed animation');
   assert(mid.width>105&&mid.width<full.width-1,'The sidebar has a real intermediate width');
   assert(mid.mainWidth>full.mainWidth&&mid.mainLeft>=mid.right-1,'Content resizes beside the moving sidebar');
   assert(mid.focused,'The replacement toggle keeps keyboard focus');
   if(width===1440&&theme==='dark'&&p[0]==='student')await capture('sidebar-contracting-resident');
   await play();await settle();const compact=await state();
   glass(compact,theme);
   if(width===1440&&p[0]==='user')await capture(`sidebar-glass-compact-${theme}`);
   assert(compact.width>=90&&compact.width<=110&&compact.mainWidth>full.mainWidth+100&&!compact.overflow);
   const expanding=await clickAndFreeze();assert(expanding.running&&expanding.width>compact.width+1&&expanding.width<full.width-1,'Expansion also interpolates its width');
   if(width===1440&&theme==='dark'&&p[0]==='student')await capture('sidebar-expanding-resident');
   await play();await settle();const restored=await state();
   glass(restored,theme);
   assert(Math.abs(restored.width-full.width)<1&&Math.abs(restored.mainWidth-full.mainWidth)<1,'Detailed layout is restored exactly');
   assert(restored.focused&&!restored.overflow&&restored.hash===full.hash,'Focus, route and viewport stay intact');
  });
 }
 await test('An interrupted sidebar transition reverses from its displayed width',async()=>{
  await page(pages[1],1440,'dark');const mid=await clickAndFreeze();
  const reverse=await clickAndFreeze();assert(reverse.running&&Math.abs(reverse.from-mid.width)<1,'Reversal starts at the displayed intermediate width');
  await play();await settle();assert.equal((await state()).compact,'false');
 });
 await test('Reduced motion skips sidebar interpolation and settles a live transition',async()=>{
  await page(pages[0],1440,'dark');await media('dark',true);
  await evaluate("document.querySelector('[data-sidebar-toggle]').click()");
  await until("document.querySelector('aside[data-portal-navigation=sidebar]')?.dataset.sidebarCollapsed==='true'",'Reduced-motion compact layout');
  const compact=await state();assert(!compact.animating&&compact.width>=90&&compact.width<=110,'Reduced motion immediately uses the compact geometry');
  await media('dark');const mid=await clickAndFreeze();assert(mid.running);
  await media('dark',true);await settle();assert.equal((await state()).compact,'false');
 });
 await test('Mobile layout skips hidden desktop sidebar animations',async()=>{
  await viewport(390,900);await load('/#/resident/dashboard','dark',false,{role:'student',setup:'resident-active',selector:'[data-dashboard-shell] main'});
  await media('dark');await evaluate("document.querySelector('[data-sidebar-toggle]').click()");
  await until("document.querySelector('aside[data-portal-navigation=sidebar]')?.dataset.sidebarCollapsed==='true'",'Hidden compact preference changes');
  assert(await evaluate("!document.querySelector('[data-sidebar-transitioning]') && document.documentElement.scrollWidth<=innerWidth"),'Mobile stays within its viewport without desktop motion');
 });
};
