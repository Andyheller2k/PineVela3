/** Real navigation with synthetic accounts; the backdrop cannot intercept taps. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,pause})=>{
 const pages=[['user','user/dashboard'],['student','resident/dashboard'],['manager','manager/dashboard'],['staff','staff/dashboard'],['admin','admin/dashboard'],['merchant','digital-market'],['field_officer','field-officer'],['user','customer-service']];
 const cases=[...pages.map(p=>[390,p]),...[320,675].flatMap(w=>[pages[1],pages[5],pages[7]].map(p=>[w,p]))];
 const contrast=(a,b)=>{const l=v=>v.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0),x=l(a),y=l(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
 for(const [width,[role,route]]of cases)for(const theme of ['light','dark'])await test(`Product navigation glass remains shaped and usable at ${width}-${theme}-${route}`,async()=>{
  await viewport(width,900);await load('/#/'+route,theme,false,{role,setup:'resident-active',selector:route==='customer-service'?'[data-support-header]':route==='field-officer'?'.verification-portal':route==='digital-market'?'[data-product-screen=market]':'[data-dashboard-shell]'});
  await evaluate("(()=>{for(const d of document.querySelectorAll('dialog[open]'))if(/welcome/i.test(d.getAttribute('aria-label')||''))d.querySelector('[aria-label=\"Close dialog\"],[aria-label=\"Close welcome\"]')?.click();return true;})()");
  await evaluate('document.fonts.ready.then(()=>true)');
  if(role==='merchant'&&width>=640){
   assert(await evaluate("![...document.querySelectorAll('nav[data-curved-navigation]')].some(n=>n.getClientRects().length)"),'Seller tablet retains its existing top navigation');
   const paint=await evaluate("(()=>{const s=getComputedStyle(document.querySelector('[data-portal-navigation=header]'));return{color:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter};})()");
   assert.equal(paint.color,theme==='light'?'rgba(255, 255, 255, 0.8)':'rgba(0, 29, 61, 0.82)');assert(paint.blur.includes('blur(10px)'));return;
  }
  await until("[...document.querySelectorAll('nav[data-curved-navigation]')].some(n=>n.getClientRects().length&&n.querySelector('.pv-nav-glass').style.clipPath)",'The visible mobile bar measures its glass silhouette');
  const paint=await evaluate("(()=>{const n=[...document.querySelectorAll('nav[data-curved-navigation]')].find(n=>n.getClientRects().length),g=n.querySelector('.pv-nav-glass'),s=n.querySelector('.pv-nav-surface'),p=s.querySelector('path'),gs=getComputedStyle(g),ns=getComputedStyle(n),fill=getComputedStyle(p).fill;const clip=gs.clipPath.match(/^path\\(\"(.*)\"\\)$/)?.[1],c=document.createElement('canvas').getContext('2d'),w=parseFloat(s.style.width),h=n.clientHeight;let sameShape=!!clip;if(clip){const a=new Path2D(clip),b=new Path2D(p.getAttribute('d'));for(const x of [1,w/2-55,w/2,w/2+55,w-1])for(const y of [20,42,80,h-1])if(c.isPointInPath(a,x,y)!==c.isPointInPath(b,x,y))sameShape=false;}return{fill,blur:gs.backdropFilter||gs.webkitBackdropFilter,shape:sameShape,samePlane:Math.abs(g.getBoundingClientRect().width-s.getBoundingClientRect().width)<1&&gs.transform===getComputedStyle(s).transform,transparentParent:ns.backgroundColor==='rgba(0, 0, 0, 0)'&&(ns.backdropFilter||ns.webkitBackdropFilter)==='none',noPointer:gs.pointerEvents==='none',overflow:document.documentElement.scrollWidth>innerWidth,inks:[...n.querySelectorAll('button:not(:disabled) .pv-nav-label')].map(e=>getComputedStyle(e).color)};})()");
  assert.equal(paint.fill,theme==='light'?'rgba(255, 255, 255, 0.8)':'rgba(0, 29, 61, 0.82)');
  assert(paint.blur.includes('blur(10px)')&&paint.shape&&paint.samePlane&&paint.transparentParent&&paint.noPointer&&!paint.overflow,'Glass follows the exact moving notch and leaves its surroundings clear');
  const rgba=paint.fill.match(/[\d.]+/g).map(Number);
  for(const ink of paint.inks)for(const underneath of [0,255])assert(contrast(ink.match(/[\d.]+/g).map(Number),rgba.slice(0,3).map(n=>n*rgba[3]+underneath*(1-rgba[3])))>=4.5,'Captions remain readable over light or dark content behind the glass');
  const target=await evaluate("(()=>{const n=[...document.querySelectorAll('nav[data-curved-navigation]')].find(n=>n.getClientRects().length),b=[...n.querySelectorAll('button[data-page-tabs]')].find(b=>!b.disabled&&b.dataset.navigationId!=='more'&&b.getAttribute('aria-current')!=='page');if(!b)return null;const r=b.getBoundingClientRect();return{id:b.dataset.navigationId,x:r.left+r.width/2,y:r.top+r.height/2};})()");
  if(target){
   await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:target.x,y:target.y});await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:target.x,y:target.y});
   await until(`[...document.querySelectorAll('nav[data-curved-navigation]')].some(n=>n.getClientRects().length&&n.dataset.activeDestination===${JSON.stringify(target.id)})`,'The glass bar passes the pointer to its selected destination');
   await pause(300);
   assert(await evaluate("(()=>{const n=[...document.querySelectorAll('nav[data-curved-navigation]')].find(n=>n.getClientRects().length);return getComputedStyle(n.querySelector('.pv-nav-glass')).transform===getComputedStyle(n.querySelector('.pv-nav-surface')).transform;})()"),'The blur stays aligned after navigation moves the notch');
  }
  if(width===390)await capture(`product-nav-glass-${route.replaceAll('/','-')}-${theme}`);
  for(const [key,value]of [['nativeTransparency','reduced'],['nativeContrast','increased']]){
   await evaluate(`document.documentElement.dataset[${JSON.stringify(key)}]=${JSON.stringify(value)};true`);
   const solid=await evaluate("(()=>{const n=[...document.querySelectorAll('nav[data-curved-navigation]')].find(n=>n.getClientRects().length),g=getComputedStyle(n.querySelector('.pv-nav-glass'));return{fill:getComputedStyle(n.querySelector('.pv-nav-surface path')).fill,blur:g.backdropFilter||g.webkitBackdropFilter};})()");
   assert.equal(solid.fill,theme==='light'?'rgb(255, 255, 255)':'rgb(0, 29, 61)');assert.equal(solid.blur,'none');
   await evaluate(`delete document.documentElement.dataset[${JSON.stringify(key)}];true`);
  }
 });
};
