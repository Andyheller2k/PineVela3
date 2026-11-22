/** Read-only browser fixtures: readable sticky support glass and reachable content. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const glass=async()=>{
  const paint=await evaluate("(()=>{const s=getComputedStyle(document.querySelector('[data-support-header]'));return{color:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter};})()");
  const color=paint.color;
  const parts=(color.match(/[\d.]+/g)||[]).map(Number);
  assert(parts.length===4&&parts[3]>=.75&&parts[3]<=.9&&paint.blur.includes('blur(10px)'),'Support glass needs a readable tint and real backdrop blur: '+color);
 };
 const support=async(route,theme,role,name,width)=>{
  await load('/#/'+route,theme,false,{...(role?{role,setup:'resident-active'}:{}),selector:'[data-support-header]'});
  await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)} && !!document.querySelector('main')`,'Support theme and content');
  await glass();
  await evaluate("(()=>{const p=document.createElement('div');p.style.height='1600px';p.textContent='Read-only scroll fixture';document.querySelector('main').append(p);scrollTo({top:450,behavior:'instant'});})()");
  await until('scrollY>100','Support document scrolls');await pause(100);await glass();
  const bounds=await evaluate("(()=>{const h=document.querySelector('[data-support-header]'),r=h.getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,viewport:innerWidth,opacity:getComputedStyle(h).opacity};})()");
  assert(Math.abs(bounds.top)<2&&bounds.bottom<900,'Header remains pinned and leaves content room');
  assert(bounds.width<=bounds.viewport&&bounds.opacity==='1','Header fits and does not fade its children');
  if(!role){await evaluate("scrollTo({top:0,behavior:'instant'})");await pause(100);}
  await capture(`chrome-${name}-${width}-${theme}`);
 };
 for(const width of [320,390,675,1440])for(const theme of ['light','dark']){
  await viewport(width,900);
  await test(`Resident content reaches navigation without a dead strip at ${width}-${theme}`,async()=>{
   await load('/#/resident/dashboard',theme,false,{role:'student',setup:'resident-active',selector:'[data-dashboard-shell] main'});
   await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)} && document.documentElement.dataset.mobileNavigation==='${width<1024}'`,'Resident theme/navigation settle');
   const layout=await evaluate("(()=>{const m=document.querySelector('[data-dashboard-shell] > main'),n=document.querySelector('[data-portal-navigation=mobile]'),r=m.getBoundingClientRect(),v=n?.getClientRects().length?n.getBoundingClientRect():null;return {main:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},nav:v?{top:v.top,bottom:v.bottom}:null,width:innerWidth};})()");
   if(layout.nav)assert(layout.main.bottom>=layout.nav.top,'There is no non-scrolling gap above bottom navigation');
   assert(layout.main.left>=0&&layout.main.right<=layout.width,'Resident content stays inside the viewport');
   await evaluate("(()=>{const m=document.querySelector('[data-dashboard-shell] > main'),spacer=document.createElement('div'),b=document.createElement('button');spacer.style.cssText='height:700px;flex-shrink:0;pointer-events:none';b.textContent='Read-only reachability fixture';b.id='pv-scroll-fixture-action';b.style.cssText='height:44px;flex-shrink:0';b.onclick=()=>b.dataset.clicked='true';m.append(spacer,b);m.scrollTo({top:0,behavior:'instant'});})()");
   await command('Input.dispatchMouseEvent',{type:'mouseWheel',x:Math.round((layout.main.left+layout.main.right)/2),y:Math.round(layout.main.top+130),deltaX:0,deltaY:220});
   await until("document.querySelector('[data-dashboard-shell] > main').scrollTop>50",'Resident wheel scroll uses the content pane');
   await evaluate("(()=>{const m=document.querySelector('[data-dashboard-shell] > main');m.scrollTo({top:m.scrollHeight,behavior:'instant'});})()");await pause(100);
   const end=await evaluate("(()=>{const b=document.getElementById('pv-scroll-fixture-action'),r=b.getBoundingClientRect(),m=document.querySelector('[data-dashboard-shell] > main').getBoundingClientRect(),n=document.querySelector('[data-portal-navigation=mobile]'),v=n?.getClientRects().length?n.getBoundingClientRect():null,x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,top:r.top,bottom:r.bottom,mainTop:m.top,visibleBottom:v?v.top:m.bottom,hit:document.elementFromPoint(x,y)===b,overflow:document.documentElement.scrollWidth>innerWidth};})()");
   assert(end.top>=end.mainTop&&end.bottom<=end.visibleBottom-10,'The final action scrolls clear of navigation');
   assert(end.hit&&!end.overflow,'No blank overlay intercepts the last action');
   await command('Input.dispatchMouseEvent',{type:'mousePressed',x:end.x,y:end.y,button:'left',clickCount:1});
   await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:end.x,y:end.y,button:'left',clickCount:1});
   assert(await evaluate("document.getElementById('pv-scroll-fixture-action').dataset.clicked==='true'"),'The visible last action receives a real pointer click');
   await capture(`chrome-resident-${width}-${theme}`);
  });
  for(const [name,route,role]of [['help','help?from=/resident/dashboard','student'],['faq','faq?from=/resident/dashboard','student'],['services','customer-service','user']]){
   await test(`Glass ${name} header before/after scrolling at ${width}-${theme}`,()=>support(route,theme,role,name,width));
  }
 }
 for(const width of [390,1440])for(const theme of ['light','dark'])for(const route of ['help?from=/','faq?from=/']){
  await viewport(width,900);
  await test(`Guest ${route.split('?')[0]} header keeps shared sticky glass at ${width}-${theme}`,()=>support(route,theme,null,'guest-'+route.split('?')[0],width));
 }
};
