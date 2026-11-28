const path = require('node:path');

module.exports = async ({assert,test,viewport,load,command,evaluate,until,capture,pause,setPartners}) => {
  const logoUrl='/partners/alphatradehub.webp';
  const first={id:'alphatradehub',name:'Alphatradehub',logoUrl};
  const section="document.getElementById('partners-section')";
  const track=`${section}.querySelector('.landing-partners-track')`;
  const scrollIntoView=()=>evaluate(`${section}.scrollIntoView({block:'center',behavior:'instant'})`);
  const motion=reduce=>command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduce?'reduce':'no-preference'}]});
  const field=(selector,value)=>evaluate(`(()=>{
    const input=document.querySelector(${JSON.stringify(selector)});
    if (!(input instanceof HTMLInputElement)) throw new Error('Partner settings input did not mount');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);

  for (const [width,theme] of [[390,'light'],[1440,'dark']]) await test(`Alphatradehub partnership strip at ${width}-${theme}`,async()=>{
    setPartners([first]);
    await viewport(width,850); await load('/#/',theme);
    await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
    await until(`${section}?.querySelector('li')?.textContent==='Alphatradehub'`,'The seeded partner appears');
    await scrollIntoView();
    await until(`${section}.querySelector('img').naturalWidth>0`,'The partner logo loads');
    assert(await evaluate(`${section}.previousElementSibling.id==='benefits'`),'The strip follows the benefits');
    assert(await evaluate(`${section}.dataset.overflow==='false' && !${section}.querySelector('button')`),'One partner remains still');
    assert(await evaluate(`getComputedStyle(${section}.querySelector('img')).backgroundColor==='rgba(0, 0, 0, 0)'`),'The logo has no solid background');
    assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'The partnership strip fits the viewport');
    await capture(`alphatradehub-${theme}`);
  });

  await test('Overflowing partners advance and respect motion controls',async()=>{
    setPartners([first,...Array.from({length:8},(_,i)=>({id:`partner-${i}`,name:`Campus Partner ${i+1}`,logoUrl}))]);
    await viewport(1440,850);await load('/#/','light');await motion(false);
    await evaluate("document.querySelector('[data-analytics-action=deny]')?.click()");
    await until(`${section}?.dataset.overflow==='true'`,'The overflowing strip becomes a carousel');
    await scrollIntoView();
    await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});
    await until(`${track}.scrollLeft>5`,'The visible carousel advances');
    await evaluate(`${section}.querySelector('[aria-label="Pause partner carousel"]').click()`);
    await pause(450);
    const paused=await evaluate(`${track}.scrollLeft`);
    await pause(5100);
    assert.equal(await evaluate(`${track}.scrollLeft`),paused);
    await motion(true);
    assert(await evaluate(`getComputedStyle(${section}.querySelector('.landing-partners-play')).display==='none'`));
    await evaluate(`${section}.querySelector('[aria-label="Next partners"]').click()`);
    await until(`${track}.scrollLeft!==${paused}`,'Manual controls work with reduced motion');
  });

  await test('Admin Settings adds a partner visible on the landing page',async()=>{
    setPartners([first]);
    await viewport(1440,850);
    await load('/#/admin/dashboard','light',false,{role:'admin',selector:'.admin-dashboard main'});
    await evaluate(`[...document.querySelectorAll('button,a')].find(item=>item.textContent.trim()==='Admin Settings'||item.getAttribute('aria-label')==='Admin Settings')?.click()`);
    await until("!!document.getElementById('admin-partners-title')",'Partner Settings is available');
    const form='form[aria-label="Add a landing page partner"]';
    await field('section[aria-label="Administrator settings"] input[type=password]','fixture-settings-key');
    await field(form+' input[type=text],'+form+' input:not([type])','Partner from Settings');
    const {root}=await command('DOM.getDocument');
    const {nodeId}=await command('DOM.querySelector',{nodeId:root.nodeId,selector:form+' input[type=file]'});
    await command('DOM.setFileInputFiles',{nodeId,files:[path.resolve('public/partners/alphatradehub.webp')]});
    await until(`!document.querySelector('${form} button[type=submit]').disabled`,'Partner form accepts the name and logo');
    await evaluate(`document.querySelector('${form} button[type=submit]').click()`);
    await until("document.body.textContent.includes('The landing page partner was saved.')",'The save is confirmed');
    await load('/#/','light');
    await until(`${section}?.textContent.includes('Partner from Settings')`,'The new partner appears on the landing page');
  });
};
