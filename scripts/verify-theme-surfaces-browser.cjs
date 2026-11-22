/** Real presentation components and compiled app CSS, with synthetic contexts.
 * All session responses are in memory. No backend or real account is used. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {build}=require('esbuild');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const workspace=process.cwd(),provider=path.join(workspace,'src/context/ThemeContext.tsx'),output='/tmp/pinevela-theme-surfaces-20261028';
 await fs.mkdir(output,{recursive:true});await fs.rm(output+'/failure.json',{force:true});
 const auth=`const user={id:'theme-surface-fixture',role:'user',name:'Visual fixture',email:'theme-fixture@pinevela.invalid'};export const useAuth=()=>({user,loading:false,restorationError:'Read-only connection fixture.',retrySession:()=>{}});`;
 const session=`export const currentSessionGeneration=()=>0;export async function sessionFetch(url,options={}){window.__surfaceRequests.push({url,method:options.method||'GET'});if(options.method&&options.method!=='GET')throw Error('No account writes in a visual fixture');const data=url==='/api/users/manager-onboarding'?{enrollments:[],policy:{googleManagerEnrollment:false}}:[];return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});}`;
 const notices=`const receivedAt=Date.now();const accountNotices={
  adminMessages:[{id:'theme-message',title:'Administrator notification',message:'Read-only theme fixture for administrator messages.',type:'info'}],
  accountAccess:{restrictions:[]},
  maintenance:{serverTime:new Date(receivedAt).toISOString(),receivedAt,notice:{id:'theme-maintenance',message:'Read-only welcome-back notification.',expiresAt:new Date(receivedAt+1800000).toISOString()}},
 };export const useNotifications=()=>({accountNotices,notifications:[{id:'theme-unread',orderId:'theme-fixture-order',title:'Unread order update',message:'A read-only unread notification.',read:false},{id:'theme-read',orderId:'theme-fixture-order',title:'Read order update',message:'A read-only earlier notification.',read:true}]});`;
 const bundle=await build({entryPoints:['tests/fixtures/themeSurfacesHarness.tsx'],bundle:true,write:false,platform:'browser',format:'iife',define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'synthetic-theme-inputs',setup(plugin){
  plugin.onResolve({filter:/AuthContext(?:\.tsx)?$/},args=>args.importer===provider?{path:path.join(workspace,'tests/fixtures/themeProviderAuth.ts')}:{path:'auth',namespace:'visual'});
  plugin.onResolve({filter:/\/session(?:\.ts)?$/},args=>args.importer===provider?{path:path.join(workspace,'tests/fixtures/themeProviderSession.ts')}:{path:'session',namespace:'visual'});
  plugin.onResolve({filter:/NotificationContext(?:\.tsx)?$/},()=>({path:'notifications',namespace:'visual'}));
  plugin.onLoad({filter:/.*/,namespace:'visual'},args=>({contents:({auth,session,notifications:notices})[args.path],loader:'js'}));
 }}]});
 const index=await fs.readFile('dist-supabase/index.html','utf8'),styles=[...index.matchAll(/href="(\/assets\/[^\"]+\.css)"/g)].map(m=>m[1]);assert(styles.length);
 const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#ffffff">'+styles.map(src=>`<link rel="stylesheet" href="${src}">`).join('')+'</head><body><div id="root" class="app-canvas"></div><script>localStorage.clear();window.__surfaceRequests=[];</script><script src="/surfaces.js"></script></body></html>';
 const server=http.createServer(async(req,res)=>{try{const route=new URL(req.url,'http://127.0.0.1').pathname;if(route==='/surfaces.js'){res.setHeader('Content-Type','application/javascript');return res.end(bundle.outputFiles[0].contents);}if(route==='/'){res.setHeader('Content-Type','text/html');return res.end(html);}if(!route.startsWith('/assets/')&&!route.startsWith('/icons/')){res.writeHead(404);return res.end();}const file=path.resolve('dist-supabase','.'+route);if(!file.startsWith(path.resolve('dist-supabase')+path.sep)){res.writeHead(403);return res.end();}const mime={'.css':'text/css','.js':'application/javascript','.png':'image/png','.otf':'font/otf','.ttf':'font/ttf','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream';res.setHeader('Content-Type',mime);res.end(await fs.readFile(file));}catch{res.writeHead(404);res.end();}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port,profile=await fs.mkdtemp('/tmp/pinevela-theme-surfaces-browser-');
 const chrome=spawn(process.env.CHROME_BIN||'/snap/chromium/current/usr/lib/chromium-browser/chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-pipe',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 let sequence=0,buffer='',stderr='',scenario='startup',debug=async()=>({});const pending=new Map(),checks=[],exceptions=[],screenshots=[];
 chrome.stderr.on('data',c=>{stderr=(stderr+c).slice(-1500)});
 chrome.stdio[4].on('data',c=>{buffer+=c;let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const m=JSON.parse(raw);if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);const p=pending.get(m.id);if(!p)continue;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}});
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(new Error(method+' timed out: '+stderr))},20000);pending.set(id,{resolve,reject,timer});chrome.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});
 try{
  const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const command=(method,params)=>send(method,params,sessionId),evaluate=async expression=>{const r=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const until=async(expression,label)=>{const end=Date.now()+10000;while(Date.now()<end){if(await evaluate(expression))return;await pause(30);}throw Error(label+' did not settle');};
  debug=()=>evaluate('({text:document.body.innerText.slice(0,1200),dataset:{...document.documentElement.dataset},requests:window.__surfaceRequests})');
  await command('Page.enable');await command('Runtime.enable');await command('Network.enable');await command('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});
  await command('Page.navigate',{url:origin});await until('window.themeSurfaceHarness?.ready','Presentation components mount');
  const contrast=(a,b)=>{const l=v=>v.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0),x=l(a),y=l(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const measure=()=>evaluate(`(()=>{const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});const nums=s=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=s;ctx.fillRect(0,0,1,1);const p=[...ctx.getImageData(0,0,1,1).data];p[3]/=255;return p;},over=(a,b)=>a.slice(0,3).map((v,i)=>v*(a[3]??1)+b[i]*(1-(a[3]??1)));const boxes=[...document.querySelectorAll('h1,h2,h3,p,label,input')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden');return boxes.map(e=>{const s=getComputedStyle(e),chain=[];let n=e;while(n){chain.unshift(n);n=n.parentElement;}let surfaces=[[255,255,255]];for(const a of chain){const c=getComputedStyle(a);if(c.backgroundClip==='text')continue;const paints=[...c.backgroundImage.matchAll(/rgba?\\(([^)]+)\\)/g)].map(m=>m[1].split(',').map(Number));if(!paints.length)paints.push(nums(c.backgroundColor));surfaces=surfaces.flatMap(base=>paints.map(p=>over(p,base)));}const ink=s.backgroundClip==='text'?[...s.backgroundImage.matchAll(/rgba?\\(([^)]+)\\)/g)].map(m=>m[1].split(',').map(Number)):[nums(s.color)];return{tag:e.tagName,text:(e.textContent||e.getAttribute('aria-label')||'input').trim().slice(0,100),ink,surfaces,size:parseFloat(s.fontSize),bold:parseInt(s.fontWeight)>=700};})})()`);
  const geometry=new Map();const scenes=['onboardings','notifications','welcome','logout','admin-message','maintenance','restriction','enrollment-resident','enrollment-seller','enrollment-manager','restoration'];
  for(const width of [390,1440])for(const theme of ['light','dark'])for(const scene of scenes){
   scenario=`${width}px ${theme} ${scene}`;await command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<640});
   await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme==='light'?'dark':'light'},{name:'prefers-reduced-motion',value:'reduce'}]});
   await evaluate(`window.themeSurfaceHarness.choose(${JSON.stringify(theme)})`);await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)}`,'Selected theme resolves independently of OS');
   await evaluate(`window.themeSurfaceHarness.show(${JSON.stringify(scene)})`);await until(`document.querySelector('[data-surface-scene]')?.dataset.surfaceScene===${JSON.stringify(scene)}`,'Scene changes');await pause(120);
   if(scene==='restriction')await evaluate('window.themeSurfaceHarness.restrict()');
   if(['welcome','logout','admin-message','maintenance','restriction'].includes(scene))await until("!!document.querySelector('dialog[open]')",'Actual popup opens');
   if(scene==='logout')await until("getComputedStyle(document.querySelector('dialog[open]').firstElementChild).transform==='none'",'Popup entry motion settles before measuring layout');
   if(scene.startsWith('enrollment-'))await until("document.querySelectorAll('[data-enrollment-fixture] input').length>=3",'Credential form loads');
   if(scene==='onboardings')assert.equal(await evaluate("document.querySelectorAll('[role=progressbar]').length"),await evaluate('window.themeSurfaceHarness.onboardingPhases'),'Every phase of every shared onboarding is rendered');
   if(scene==='notifications')assert.equal(await evaluate('document.querySelectorAll("[data-notification-id]").length'),2,'Read and unread notices render');
   assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Surface fits viewport');const text=await measure();assert(text.length,'Actual text renders');
   for(const item of text){if(!item.ink.length)continue;for(const ink of item.ink)for(const surface of item.surfaces)assert(contrast(ink,surface)>=(item.size>=24||item.size>=18.66&&item.bold?3:4.5),`${scenario}: ${item.tag} ${item.text} contrast ${contrast(ink,surface).toFixed(2)} (${JSON.stringify(ink)} on ${JSON.stringify(surface)})`);}
   const panel=await evaluate("(()=>{const e=document.querySelector('dialog[open]')?.firstElementChild||document.querySelector('[data-surface-scene]'),r=e.getBoundingClientRect();return{width:r.width,height:r.height}})()");const key=width+':'+scene;if(theme==='light')geometry.set(key,panel);else for(const side of ['width','height'])assert(Math.abs(panel[side]-geometry.get(key)[side])<1,scene+' shares geometry between themes');
   if(width===390&&['onboardings','notifications','welcome','enrollment-manager','restoration'].includes(scene)){const shot=await command('Page.captureScreenshot',{format:'png'}),file=`${output}/${width}-${theme}-${scene}.png`;await fs.writeFile(file,Buffer.from(shot.data,'base64'));screenshots.push(file);}
   checks.push(scenario);console.log('PASS '+scenario);
  }
  const requests=await evaluate('window.__surfaceRequests');assert(requests.every(r=>r.method==='GET'),'All synthetic session calls are reads');assert.equal(exceptions.length,0,exceptions.join('\n'));
  const report={passed:true,scenes:checks.length,checks,sharedOnboardingPhases:await evaluate('window.themeSurfaceHarness.onboardingPhases'),screenshots,syntheticContextInputs:true,realAuthenticationTested:false,externalApiRequests:0,accountWrites:0,runtimeExceptions:exceptions.length};await fs.writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,scenes:checks.length,report:output+'/report.json'}));
 }catch(e){await fs.writeFile(output+'/failure.json',JSON.stringify({scenario,error:e.message,exceptions,debug:await debug().catch(()=>({}))},null,2)+'\n');console.error(JSON.stringify({passed:false,scenario,error:e.message}));process.exitCode=1;}
 finally{chrome.kill();for(const p of pending.values()){clearTimeout(p.timer);p.reject(new Error('Browser closed'));}server.close();await fs.rm(profile,{recursive:true,force:true}).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1});
