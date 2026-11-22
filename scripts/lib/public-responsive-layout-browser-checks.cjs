/** Compact navigation and story geometry, using only owned local fixtures. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const wait=(expression,label)=>until('Boolean('+expression+')',label);
 for(const width of [390,640,675,768,1023])for(const theme of ['light','dark']){
  const scene=`${width}-${theme}`;
  await test(`Compact menu keeps its links separate at ${scene}`,async()=>{
   await viewport(width,width===675?390:650);await load('/#/',theme);
   await wait("document.querySelector('.public-header-menu-toggle') && document.fonts.status==='loaded'",'Compact header is ready');
   await evaluate("document.querySelector('.public-header-menu-toggle').click()");
   await wait("document.querySelector('#public-header').dataset.menuOpen==='true'",'Navigation opens');
   assert(await evaluate("(()=>{const groups=[...document.querySelectorAll('.public-header-discovery,.public-header-support')];return groups.every(g=>{const r=g.getBoundingClientRect();return [...g.children].every(e=>{const b=e.getBoundingClientRect();return b.top>=r.top-1&&b.bottom<=r.bottom+1&&b.height<=58});});})()"),'Navigation rows remain inside their groups without stretched gaps');
   assert(await evaluate("(()=>{const n=document.querySelector('.public-header-sections').getBoundingClientRect(),a=document.querySelector('.public-header-account').getBoundingClientRect();return a.top>=n.bottom+8;})()"),'FAQ, Help and theme controls remain above account buttons');
   assert(await evaluate("document.querySelector('#public-header').getBoundingClientRect().bottom<=innerHeight"),'The menu stays inside a short viewport');
   await evaluate("(()=>{const p=document.querySelector('.public-header-panel');p.scrollTop=p.scrollHeight;})()");
   assert(await evaluate("(()=>{const p=document.querySelector('.public-header-panel').getBoundingClientRect();return [...document.querySelectorAll('.public-header-account-button')].every(e=>{const r=e.getBoundingClientRect();return r.top>=p.top&&r.bottom<=p.bottom+1;});})()"),'Login and Sign Up remain reachable by scrolling the menu');
   if(width===390||width===675)await capture(`compact-menu-${scene}`);
   await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
   await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
   await wait("document.querySelector('#public-header').dataset.menuOpen==='false'",'Escape closes navigation');
   assert(await evaluate("document.activeElement===document.querySelector('.public-header-menu-toggle')"),'Closing restores focus to Menu');
  });
  if(width===1023)continue;
  await test(`Story pictures never cover copy at ${scene}`,async()=>{
   await viewport(width,750);await load('/#/',theme);
   await wait("document.querySelector('.company-image-card.public-scroll-item') && document.fonts.status==='loaded'",'Story scenes are ready');
   const chapters=await evaluate("[...document.querySelectorAll('.company-chapter')].filter(e=>e.querySelector('.company-image-card')).map(e=>e.id)");
   for(const id of chapters){
    const geometry=await evaluate(`(()=>{const s=document.getElementById(${JSON.stringify(id)}),a=s.querySelector('.company-image-card'),b=s.querySelector('.company-copy'),raw=e=>e.getBoundingClientRect().top-(parseFloat(e.style.getPropertyValue('--scroll-y'))||0)+scrollY;return {image:raw(a),copy:raw(b),height:b.getBoundingClientRect().height,header:document.querySelector('#public-header').getBoundingClientRect().height}})()`);
    for(const position of [geometry.image-geometry.header-24,geometry.copy-geometry.header-24,geometry.copy+geometry.height*.6-geometry.header]){
     await evaluate(`scrollTo({top:${position},behavior:'instant'})`);await pause(90);
     assert(await evaluate(`(()=>{const s=document.getElementById(${JSON.stringify(id)}),a=s.querySelector('.company-image-card').getBoundingClientRect(),b=s.querySelector('.company-copy').getBoundingClientRect();return !(a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5);})()`),'The picture and its text keep separate layout space while scrolling');
     if(width<=640)assert(await evaluate(`parseFloat(document.getElementById(${JSON.stringify(id)}).querySelector('.company-image-card').style.getPropertyValue('--scroll-y'))===0`),'Stacked pictures never pin over their copy');
    }
   }
   if(width===390||width===675){
    await evaluate("(()=>{const a=document.querySelector('.company-image-card');scrollTo({top:a.getBoundingClientRect().top-(parseFloat(a.style.getPropertyValue('--scroll-y'))||0)+scrollY-document.querySelector('#public-header').getBoundingClientRect().height-24,behavior:'instant'});})()");await pause(90);
    await capture(`responsive-story-${scene}`);
   }
   assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"),'The responsive story adds no horizontal overflow');
  });
 }
};
