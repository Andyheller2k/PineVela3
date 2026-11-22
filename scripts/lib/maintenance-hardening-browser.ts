/** Actual built dashboards, real local HTTP and GoTrue cookies. No API mocks. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';

const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
export async function verifyMaintenanceBrowser(origin:string,people:{manager:any;staff:any;resident:any},evidence:string) {
  const labels:string[]=[], requests:Array<{url:string;method:string}>=[];
  const profile=await fs.mkdtemp('/tmp/pinevela-maintenance-browser-');
  const probe=net.createServer();await new Promise<void>(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=(probe.address() as any).port;await new Promise<void>(resolve=>probe.close(()=>resolve()));
  const chrome=spawn('/snap/bin/chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
    '--no-first-run','--remote-debugging-port='+port,'--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
  let ws:WebSocket|undefined,seq=0,step='launch';
  const pending=new Map<number,{resolve:(v:any)=>void;reject:(e:Error)=>void;timer:NodeJS.Timeout}>();
  let command:(method:string,params?:any)=>Promise<any>;
  try {
    let target:any;
    for(let i=0;i<150;i++) {try {target=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find((x:any)=>x.type==='page');}catch{}if(target)break;if(chrome.exitCode!==null)break;await pause(200);}
    assert(target,'Owned headless Chromium starts');
    ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise<void>((resolve,reject)=>{ws!.onopen=()=>resolve();ws!.onerror=()=>reject(Error('Owned browser connection failed'));});
    command=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},30000);pending.set(id,{resolve,reject,timer});ws!.send(JSON.stringify({id,method,params}));});
    ws.onmessage=event=>{
      const msg=JSON.parse(String(event.data));
      if(msg.id) {const item=pending.get(msg.id);if(item){clearTimeout(item.timer);pending.delete(msg.id);msg.error?item.reject(Error(msg.error.message)):item.resolve(msg.result);}}
      else if(msg.method==='Fetch.requestPaused') {
        const url=new URL(msg.params.request.url),local=url.origin===origin||['data:','blob:'].includes(url.protocol);
        void command(local?'Fetch.continueRequest':'Fetch.failRequest',local?{requestId:msg.params.requestId}:{requestId:msg.params.requestId,errorReason:'BlockedByClient'}).catch(()=>{});
      } else if(msg.method==='Network.requestWillBeSent') {
        const req=msg.params.request,u=new URL(req.url);if(u.origin===origin&&u.pathname.includes('/issue-reports'))requests.push({url:u.pathname,method:req.method});
      }
    };
    await command('Page.enable');await command('Runtime.enable');await command('Network.enable');
    await command('Fetch.enable',{patterns:[{urlPattern:'*'}]});
    const evaluate=async(expression:string)=>{const result=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error('Browser JS failed: '+(result.exceptionDetails.exception?.description||result.exceptionDetails.text));return result.result.value;};
    const until=async(expression:string,label=expression)=>{const end=Date.now()+45000;while(Date.now()<end){if(await evaluate(expression))return;await pause(150);}throw Error('UI condition timed out at '+step+': '+label);};
    const visible=`e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[inert]')`;
    const root=`(document.querySelector('dialog[open]:last-of-type')||document)`;
    const findButton=(text:string)=>`[...${root}.querySelectorAll('button')].filter(${visible}).find(e=>((e.innerText||e.getAttribute('aria-label')||'').trim().split('\\n')[0]===${JSON.stringify(text)}||e.getAttribute('aria-label')===${JSON.stringify(text)}))`;
    const click=async(text:string)=>{
      console.log(JSON.stringify({browserAction:text}));
      await until(`!!(${findButton(text)})`,'button '+text);
      await evaluate(`(()=>{const e=${findButton(text)};if(e.disabled)throw Error('Button disabled: '+${JSON.stringify(text)});e.scrollIntoView({block:'center'});e.click();})()`);
    };
    const fill=async(label:string,value:string)=>{
      const selector=`${root}.querySelector('[aria-label='+${JSON.stringify(JSON.stringify(label))}+']')`;
      await until(`!!(${selector})`,'field '+label);
      await evaluate(`(()=>{const e=${selector};const p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    };
    const load=async(who:keyof typeof people,theme='light',width=1440)=>{
      step='load '+who+' '+theme;console.log(JSON.stringify({browserStage:step}));const person=people[who];
      assert.equal((await person.s.request('/api/auth/appearance',{theme},{method:'PUT'})).status,200);
      // A hash-only navigation would retain the preceding role's mounted AuthProvider.
      // Unload it before swapping genuine cookies in this owned test browser.
      await command('Page.navigate',{url:'about:blank'});
      await until(`location.href==='about:blank'`,'previous account unloaded');
      await command('Network.clearBrowserCookies');
      await command('Network.setCookies',{cookies:[...person.s.cookies].map(([name,value]:any)=>({name,value,url:origin+'/',path:'/',httpOnly:true,sameSite:'Lax'}))});
      await command('Emulation.setDeviceMetricsOverride',{width,height:width<500?844:1000,deviceScaleFactor:1,mobile:width<500});
      await command('Page.navigate',{url:origin+'/#/'+who+'/dashboard'});
      await until(`!!document.querySelector('[aria-label="${who[0].toUpperCase()+who.slice(1)} navigation"]')`,'dashboard navigation');
      await until(`document.documentElement.dataset.theme===${JSON.stringify(theme)}`,'real account theme');
      // Managers may have a genuine first-visit welcome dialog.
      await evaluate(`(()=>{const e=document.querySelector('dialog[open] button[aria-label="Close welcome message"]');e?.click();})()`);
    };
    const authManager=async()=>{
      await until(`!!document.querySelector('dialog[aria-label="Authorize manager action"][open]')`,'operation-key challenge');
      await evaluate(`(()=>{const e=document.querySelector('dialog[aria-label="Authorize manager action"] input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(people.manager.s.managerKey)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await click('Confirm change');await until(`!document.querySelector('dialog[aria-label="Authorize manager action"][open]')`,'key challenge resolved');
    };
    const ticket=(await people.resident.s.request('/api/issue-reports',{title:'Browser repair workflow',description:'Actual dashboard interaction fixture.',category:'Plumbing'}));
    assert.equal(ticket.status,201);const id=ticket.data.id;
    const state=async()=>{const result=await people.manager.s.request('/api/issue-reports');assert.equal(result.status,200);return result.data.find((x:any)=>x.id===id);};
    const untilState=async(predicate:(x:any)=>boolean)=>{const end=Date.now()+30000;while(Date.now()<end){if(predicate(await state()))return;await pause(200);}throw Error('Workflow state timed out at '+step);};
    const openManager=async()=>{
      await load('manager');
      // Close the observed first-visit manager welcome using its explicit dismiss control.
      await evaluate(`(()=>{const d=[...document.querySelectorAll('dialog[open]')].find(x=>/Welcome/.test(x.innerText));if(d){const b=[...d.querySelectorAll('button')].find(x=>/close|later|dashboard|got it/i.test(x.getAttribute('aria-label')||x.innerText));b?.click();}})()`);
      await click('Maintenance Hub');await until(`document.body.innerText.includes('Browser repair workflow')`,'ticket list');
      await evaluate(`(()=>{const e=[...document.querySelectorAll('h4,h3,button')].find(e=>e.textContent.trim()==='Browser repair workflow');if(!e)throw Error('Ticket title missing');e.click();})()`);
      await until(`!!document.querySelector('dialog[aria-label="Maintenance ticket details"][open]')`,'ticket details');
    };
    step='manager dispatch';await openManager();await fill('Select Residence Staff',people.staff.staffId);await click('Assign and Dispatch Work Order');await authManager();
    await untilState(x=>x.staffId===people.staff.staffId||x.assignedStaffId===people.staff.staffId);labels.push('Manager dispatch button and real operation-key confirmation');
    await load('staff','light',390);step='staff decline';await click('Decline Work Order');await click('Decline & Send');
    await until(`!!document.querySelector('#staff-decline-error')`,'inline decline error');await fill('REASON FOR DECLINING','Tools need preparation');await click('Decline & Send');
    await untilState(x=>x.staffDeclined);labels.push('Mobile staff decline validates inline and persists a real decision');
    assert.equal((await people.manager.s.request('/api/issue-reports/'+id+'/assign',{staffId:people.staff.staffId})).status,200);
    await load('staff','dark',390);step='staff accept';const before=requests.filter(x=>x.url.endsWith('/accept-assignment')&&x.method==='POST').length;
    await until(`!!(${findButton('Acknowledge & Set In Progress')})`,'assigned acknowledgement control');
    await evaluate(`(()=>{const e=${findButton('Acknowledge & Set In Progress')};e.click();e.click();})()`);
    await untilState(x=>x.staffAccepted);assert.equal(requests.filter(x=>x.url.endsWith('/accept-assignment')&&x.method==='POST').length-before,1);
    labels.push('Same-tick duplicate acknowledgement produces exactly one real request');
    await click('Request SLA Extension');await click('Send Request');await until(`!!document.querySelector('#staff-reschedule-error')`,'inline extension error');
    await fill('REASON FOR EXTENSION','Replacement part arrives tomorrow');await fill('REQUESTED TIME LIMIT','48h');await click('Send Request');
    await untilState(x=>x.rescheduleRequested);labels.push('Dark mobile extension form validates and submits');
    step='manager approves';await openManager();await click('Approve New Extension Timeframe');await authManager();await untilState(x=>x.timeframe==='48h'&&!x.rescheduleRequested);
    labels.push('Manager approves the requested extension through its dialog');
    const complete=async(theme:string)=>{
      await load('staff',theme,390);step='staff completion';await click('Mark Resolved (Awaiting Sign-off)');await click('Confirm Completed');
      await until(`!!document.querySelector('#staff-completion-error')`,'inline completion error');await fill('COMPLETION REMARKS','Replaced seal and pressure-tested the repair');
      await click('Confirm Completed');await untilState(x=>x.staffCompleted);await until(`!document.querySelector('dialog[aria-label="Submit Repair Resolution Details"][open]')`,'completion dialog dismissed');
    };
    await complete('light');labels.push('Mobile completion validates before submitting and updates the dashboard');
    const residentModal=async(theme:string)=>{
      await load('resident',theme,390);await click('Verify & Confirm Fix');
      await until(`!!document.querySelector('[data-maintenance-confirm-form]')`,'resident decision form');
      const geometry=await evaluate(`(()=>{const f=document.querySelector('[data-maintenance-confirm-form]'),r=f.getBoundingClientRect();return {width:r.width,left:r.left,viewport:innerWidth,theme:document.documentElement.dataset.theme};})()`);
      assert.ok(geometry.width>200&&geometry.left>=0&&geometry.left+geometry.width<=geometry.viewport+1,'Resident decision form fits phone width');
      const shot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(path.join(evidence,'maintenance-resident-'+theme+'.png'),Buffer.from(shot.data,'base64'));
    };
    await residentModal('light');await click('Cancel');await residentModal('dark');step='resident follow-up';
    await evaluate(`(()=>{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.trim()==='Still needs work');e.click();})()`);
    await fill('Repair feedback (visible within your residence)','   ');await click('Request follow-up');await until(`!!document.querySelector('#repair-decision-error')`,'inline follow-up error');
    assert.equal(await evaluate(`document.querySelectorAll('[aria-label^="Rate repair"]').length`),0);
    await fill('Repair feedback (visible within your residence)','Still leaking when the tap is fully open');await click('Request follow-up');await untilState(x=>x.workflowState==='follow_up');
    labels.push('Resident follow-up has no hidden rating, validates feedback and reopens the actual ticket');
    await complete('dark');await residentModal('light');step='resident confirms';await click('Rate repair 4 stars');
    await fill('Repair feedback (visible within your residence)','The follow-up repair works correctly');await click('Confirm repair');await untilState(x=>x.studentConfirmed&&x.studentRating===4);
    labels.push('Resident confirms the follow-up with an explicit repair rating');
    step='manager closes';await openManager();await click('Archive & Close Work Order');await authManager();await untilState(x=>x.workflowState==='closed');
    labels.push('Manager closes the confirmed work order through the actual dashboard');
    return {passed:true,checks:labels.length,labels,genuineBuiltDashboards:true,externalRequestsBlocked:true,apiMocks:false};
  } catch(error) {
    await fs.mkdir('.security',{recursive:true});
    await fs.writeFile('.security/maintenance-browser-failure.json',JSON.stringify({step,error:String(error)},null,2),{mode:0o600});
    if(command!){try {const shot=await command('Page.captureScreenshot',{format:'png'});await fs.writeFile('.security/maintenance-browser-failure.png',Buffer.from(shot.data,'base64'));}catch{}}
    throw Error('Maintenance browser verification failed at '+step+': '+String(error));
  } finally {
    for(const item of pending.values())clearTimeout(item.timer);pending.clear();ws?.close();chrome.kill('SIGTERM');
    for(let i=0;i<30&&chrome.exitCode===null;i++)await pause(100);
    if(chrome.exitCode===null)chrome.kill('SIGKILL');
    await fs.rm(profile,{recursive:true,force:true});
  }
}
