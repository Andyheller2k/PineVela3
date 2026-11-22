const {stores}=require('./nearby-ui-fixtures.cjs');
module.exports=async({assert,test,viewport,load,evaluate,until,capture,pause})=>{
 const wait=(expression,label)=>until('Boolean('+expression+')',label);
 const click=selector=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing map control');e.click();})()`);
 const chooseStore=async()=>{
  await click('[aria-label="Find shops and services nearby"]');
  await wait(`document.querySelector('[data-map-search-result="store:${stores[0].id}"]')`,'Map store result loads');
  await evaluate("(()=>{const e=document.querySelector('[aria-label=\"Search shops and services on map\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Campus Supply');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await wait(`document.querySelector('[data-map-search-result="store:${stores[0].id}"]') && !document.querySelector('[data-map-search-result="store:${stores[1].id}"]')`,'Store search stays scoped');
  await click(`[data-map-search-result="store:${stores[0].id}"]`);
  await wait("[...document.querySelectorAll('.nearby-map-results button')].some(b=>b.textContent.trim()==='View shop')",'Selected shop can open');
  await evaluate("[...document.querySelectorAll('.nearby-map-results button')].find(b=>b.textContent.trim()==='View shop').click();true");
 };
 for(const width of [390,1440])for(const theme of ['light','dark'])await test(`Map opens a store inside the user page at ${width}-${theme}`,async()=>{
  await viewport(width);await load('/#/user/dashboard',theme,false,{role:'user',selector:'.user-market-panel .marketplace-filter-bar'});
  await evaluate("(()=>{for(const d of document.querySelectorAll('dialog[open]'))if(d.getAttribute('aria-label')?.includes('Welcome'))d.querySelector('[aria-label=\"Close dialog\"]')?.click();})()");
  await chooseStore();
  await wait(`document.querySelector('dialog[aria-label="Merchant storefront"][open] [data-market-storefront="${stores[0].id}"]')`,'Authenticated storefront loads inside dashboard');
  assert(await evaluate("location.hash.startsWith('#/user/dashboard') && !!document.querySelector('.user-dashboard') && !document.querySelector('#public-header')"),'Opening the map store retains the user route and dashboard navigation');
  assert(await evaluate("document.querySelector('[data-market-storefront]').textContent.includes('Campus Supply')"),'The selected real fixture store is displayed');
  await capture(`map-store-${width}-${theme}`);
  await click('[aria-label="Close storefront"]');
  await wait("!document.querySelector('dialog[aria-label=\"Merchant storefront\"]')",'Closing the store returns to the existing user page');
  assert(await evaluate("location.hash.startsWith('#/user/dashboard') && !!document.querySelector('.user-market-panel')"));
 });
 await test('Anonymous map links retain the public storefront',async()=>{
  await viewport(390);await load('/#/pinemarket','light');await chooseStore();
  await wait(`location.hash.startsWith('#/pinemarket/stores/${stores[0].id}') && document.querySelector('[data-market-storefront]')`,'Public store route still works');
  assert(await evaluate("!!document.querySelector('#public-header')"),'Public visitors keep public navigation');
 });
};
