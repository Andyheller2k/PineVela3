/** Exercise the manager UI against local room and sign-in fixtures only. */
module.exports=async({assert,test,viewport,load,command,evaluate,until,capture,origin,roomDeliveries,occupiedEmail,newRecipientEmail})=>{
 const find=selector=>`document.querySelector(${JSON.stringify(selector)})`;
 const button=(selector,label)=>`[...${find(selector)}.querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(label)})`;
 const click=expression=>evaluate(`(${expression}).click()`);
 const fill=(selector,value)=>evaluate(`(()=>{
  const input=${find(selector)};
  const prototype=input instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,${JSON.stringify(value)});
  input.dispatchEvent(new Event('input',{bubbles:true}));
 })()`);
 const tap=async expression=>{
  await evaluate(`(${expression}).scrollIntoView({block:'center',behavior:'instant'})`);
  const point=await evaluate(`(()=>{
   const control=${expression},rect=control.getBoundingClientRect();
   const x=(rect.left+rect.right)/2,y=(rect.top+rect.bottom)/2;
   return {x,y,label:control.textContent.trim(),hit:control.contains(document.elementFromPoint(x,y))};
  })()`);
  assert(point.hit,`The rendered ${point.label} button receives pointer input`);
  await command('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y});
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y});
 };
 const grid='[style*=strict].custom-scrollbar';
 const dialog='dialog[aria-label="Send Room Key to PineVela Notifications"]';
 const auth='dialog[aria-label="Authorize manager action"]';
 const card=number=>`article[aria-label="Room ${number}"]`;
 const recipient=dialog+' input[type=email]';
 const roomPath='/user/dashboard?tab=login-room';
 const activateUrl=origin+'/#'+roomPath;

 for(const [width,theme] of [[390,'dark'],[1440,'light']])await test(`${width}px ${theme} room key actions stay accessible`,async()=>{
  await viewport(width,850);
  await load('/?visual_nav_urgency=primary#/manager/dashboard',theme,false,{role:'manager',selector:'[data-dashboard-shell]'});
  if(width<1024){
   await click(find('.mobile-bottom-nav [data-navigation-id="more"]'));
   const blocks=find('[data-portal-navigation="menu"] [data-navigation-id="blocks"]:not([disabled])');
   await until(`!!${blocks}`,'Blocks destination');
   await click(blocks);
  }else{
   const blocks=`[...document.querySelectorAll('[data-portal-navigation="sidebar"] button')].find(button=>button.textContent.includes('Blocks'))`;
   await until(`!!(${blocks})`,'Blocks destination');
   await click(blocks);
  }
  await until(`${find(grid)}?.querySelectorAll('[data-index]').length>2`,'Virtualized rows are visible');
  await until(`(()=>{
   const rows=[...${find(grid)}.querySelectorAll('[data-index]')];
   return rows.every((row,index)=>!index||row.getBoundingClientRect().top>=rows[index-1].getBoundingClientRect().bottom-1);
  })()`,'The tall occupied row cannot cover the following row');
  await command('Browser.grantPermissions',{origin,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});
  await tap(button(card(1),'Copy link'));
  await until(`!!(${button(card(1),'Copied')})`,'Successful clipboard write updates the label');
  assert.equal(await evaluate('navigator.clipboard.readText()'),activateUrl,'The link contains only the Room page, without a key or email');
  await tap(button(card(1),'Resend key'));
  await until(`!!${find(recipient)}`,'Occupied key opens the send form');
  assert.equal(await evaluate(`${find(recipient)}.value`),occupiedEmail,'Prefill the email of the current resident');
  await click(button(dialog,'Copy key & link'));
  await until(`!!(${button(dialog,'Copied')})`,'Copy the formatted access details');
  const copy=await evaluate('navigator.clipboard.readText()');
  assert(copy.includes('Room key: TEST0000')&&copy.endsWith(activateUrl),'Copied details include the key and separate Room link');
  await submitDelivery(width===390?newRecipientEmail:occupiedEmail,width===390?'current resident’s primary account':'delivered to the recipient');
  const close=find(dialog+' [aria-label="Close dialog"]');
  await until(`${close} && !${close}.disabled`,'Delivery and room list refresh are finished');
  await click(close);
  await until(`!${find(dialog)}`,'Delivery dialog closed');

  // Jump to the end of the selected wing to exercise rows mounted on demand.
  await evaluate(`${find(grid)}.scrollTop=${find(grid)}.scrollHeight`);
  await until(`!!${find(card(90))}`,'Last room can be reached by scrolling');
  assert(await evaluate(`${find(grid)}.querySelectorAll('article').length<90`),'Offscreen rooms remain virtualized');
  await tap(button(card(90),'Send key'));
  assert.equal(await evaluate(`${find(recipient)}.value`),'','An available room starts with an empty recipient');
  await submitDelivery(newRecipientEmail,'delivered to the recipient');
  await capture(`${width}-room-key-delivery`);
 });

 async function submitDelivery(email,expected){
  await fill(recipient,email);
  const start=roomDeliveries.length;
  await click(find(dialog+' button[type=submit]'));
  await until(`!!${find(auth+' input')}`,'The manager must confirm with their authorization code');
  await fill(auth+' input','246802');
  await evaluate(`${find(auth+' form')}.requestSubmit()`);
  await until(`${find(dialog)}?.textContent.includes(${JSON.stringify(expected)})`,'The server receipt or denial is visible');
  const attempts=roomDeliveries.slice(start);
  assert.deepEqual(attempts.map(request=>request.proof),[false,true]);
  assert.deepEqual(attempts[0].body,attempts[1].body,'Challenge retry preserves the same delivery request');
  assert.deepEqual(Object.keys(attempts[1].body).sort(),['customNote','keyId','recipientEmail','requestId']);
  assert.equal(attempts[1].body.recipientEmail,email);
 }

 await test('Shared Room link resumes after signing into the primary account',async()=>{
  await viewport(390,844);
  await load('/#'+roomPath,'light',false,{selector:'.login-credentials-form'});
  assert.equal(await evaluate("new URLSearchParams(location.hash.split('?')[1]).get('next')"),roomPath);
  await fill('.login-credentials-form input[aria-label="Email address"]',newRecipientEmail);
  await fill('.login-credentials-form input[aria-label="Password"]','Fixture-only passphrase');
  await evaluate("document.querySelector('.login-credentials-form').requestSubmit()");
  await until(`location.hash===${JSON.stringify('#'+roomPath)} && !!document.querySelector('[data-dashboard-view="login-room"]')`,'Signed-in user arrives in the Room tab');
 });
};
