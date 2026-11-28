/** Built seller UI with loopback-only store, settings and checkout fixtures. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

module.exports = async ({ viewport, load, evaluate, until, test, capture, pause, output, setSubscriptionRates, subscriptionCheckouts, settingsStreams }) => {
  const measurements = [];
  const plans = ['default', 'star', 'pro'];
  const initialRates = { default: 7.25, star: 127.35, pro: 211.5 };
  const capacity = { default: ['20', '1', '200'], star: ['100', '5', '600'], pro: ['200', '10', '900'] };
  const card = plan => `[data-plan-id="${plan}"]`;
  const choose = plan => `[data-seller-plan-select="${plan}"]`;
  const price = plan => `[data-subscription-price="${plan}"]`;
  const checkout = plan => `[data-subscription-checkout="${plan}"]`;
  const click = async selector => {
    const clicked = await evaluate(`(()=>{const control=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.getClientRects().length);if(!control)return false;control.click();return true;})()`);
    assert(clicked, `Visible control ${selector}`);
  };
  const open = async (width, theme, plan = 'default', prices) => {
    setSubscriptionRates(initialRates);
    await viewport(width);
    await load('/#/digital-market', theme, false, { role: 'merchant', plan, prices, selector: '[data-product-screen="market"] main' });
    if (width < 640) {
      await click('[data-navigation-id="more"]');
      await until(`!!document.querySelector('[data-portal-navigation="menu"]')`, 'Seller navigation reaches More');
      await click('[data-navigation-id="upgrade"]');
    } else {
      await click('nav[aria-label="Seller sections"] [data-navigation-id="upgrade"]');
    }
    await until(`!!document.querySelector('[data-seller-subscriptions]')&&!document.querySelector('dialog[open]')`, 'Seller plans load');
    await until(`document.querySelector('[data-subscription-price]')?.textContent!=='Loading prices…'`, 'Admin prices load');
    await pause(300);
  };
  const snapshot = () => evaluate(`(()=>{
    const root=document.querySelector('[data-seller-subscriptions]');
    const cards=[...root.querySelectorAll('[data-plan-id]')].map(card=>{
      const bounds=card.getBoundingClientRect(), action=card.querySelector('[data-subscription-checkout]');
      const {backgroundImage, color}=getComputedStyle(card), button=getComputedStyle(action);
      return {id:card.dataset.planId, current:card.hasAttribute('data-is-current'), visible:!!bounds.width,
        x:bounds.x,right:bounds.right,y:bounds.y,price:card.querySelector('[data-subscription-price]').textContent,
        capacity:[...card.querySelectorAll('.seller-plan-capacity dd')].map(e=>e.textContent),
        backgroundImage,color,action:action.textContent,actionHeight:action.getBoundingClientRect().height,
        actionBackground:button.backgroundImage,actionColor:button.color};
    });
    return {current:root.dataset.currentPlan,cards,picker:!!root.querySelector('.seller-plans-picker').getClientRects().length,
      overflow:document.documentElement.scrollWidth>innerWidth+1};
  })()`);
  const colors = value => [...value.matchAll(/rgba?\(([^)]+)\)/g)].map(match => match[1].split(',').map(Number));
  const luminance = rgb => rgb.slice(0, 3).map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const contrast = (ink, background) => {
    const a = luminance(ink), b = luminance(background);
    return (Math.max(a,b) + .05) / (Math.min(a,b) + .05);
  };

  for (const width of [320, 390, 430, 1440]) for (const theme of ['light', 'dark']) for (const plan of plans) {
    await test(`${width}px ${theme} seller subscription plan cards ${plan}`, async () => {
      const before = subscriptionCheckouts.length;
      await open(width, theme, plan);
      const data = await snapshot();
      const visible = data.cards.filter(tier => tier.visible);
      assert.equal(data.current, plan);
      assert.equal(data.picker, width < 640);
      assert.deepEqual(data.cards.map(tier => tier.id), plans);
      assert.deepEqual(visible.map(tier => tier.id), width < 640 ? [plan] : plans);
      assert(!data.overflow && visible.every(tier => tier.x >= 0 && tier.right <= width + 1));
      for (const tier of data.cards) {
        assert.equal(tier.current, tier.id === plan);
        assert.deepEqual(tier.capacity, capacity[tier.id]);
        assert.equal(tier.price, 'GH₵' + initialRates[tier.id].toFixed(2));
        assert(tier.action.startsWith(tier.current ? 'Renew Pine' : 'Choose Pine'));
        if (tier.visible) {
          const stops = colors(tier.backgroundImage).filter(color => (color[3] ?? 1) === 1);
          assert(stops.length > 0 && stops.every(stop => contrast(colors(tier.color)[0], stop) >= 4.5), 'Readable plan card text');
          const actionStops = colors(tier.actionBackground);
          assert(actionStops.some(stop => stop.join(',') === (theme === 'light' ? '0,53,102' : '255,195,0')));
          assert(tier.actionHeight >= 44 && actionStops.every(stop => contrast(colors(tier.actionColor)[0], stop) >= 4.5), 'Readable, reachable checkout');
        }
      }
      if (width < 640) {
        const nav = await evaluate(`(()=>{const n=document.querySelector('.pv-bottom-navigation'),r=n.getBoundingClientRect(),button=n.querySelector('[data-mobile-central-action]');return {bottom:r.bottom,height:r.height,viewport:innerHeight,label:button?.getAttribute('aria-label'),active:n.querySelector('[data-nav-selected="true"] .pv-nav-label')?.textContent};})()`);
        assert(nav.height > 0 && Math.abs(nav.bottom - nav.viewport) <= 1);
        assert.equal(nav.label, 'Publish');
        assert.equal(nav.active, 'More');
        const another = plans.find(candidate => candidate !== plan);
        await click(choose(another));
        await until(`!!document.querySelector('${card(another)}').getClientRects().length`, 'Mobile picker shows the selected plan card');
        assert.equal((await snapshot()).cards.filter(tier => tier.visible).length, 1);
        await click(choose(plan));
      } else {
        assert(visible.every((tier,index) => tier.y === visible[0].y && (!index || tier.x > visible[index-1].right)), 'Three independent plan cards share one desktop row');
      }
      assert.equal(subscriptionCheckouts.length, before, 'Viewing a plan does not start payment');
      assert(await evaluate(`document.querySelector('.seller-billing-details').textContent.includes('two months')&&document.querySelector('.seller-billing-details').textContent.includes('View unfinished payments')`));
      if (width === 390 || width === 1440) {
        await capture(`${width}-${theme}-${plan}-subscription`);
      }
      measurements.push({ width, theme, plan, ...data });
    });
  }

  for (const theme of ['light', 'dark']) {
    await test(`${theme} seller subscription admin price changes update without page reload`, async () => {
      await open(390, theme);
      const page = await evaluate('location.href');
      const deadline = Date.now() + 10000;
      while (!settingsStreams.size && Date.now() < deadline) await pause(50);
      assert(settingsStreams.size, 'Settings query has its normal realtime subscription');
      setSubscriptionRates({ default: 9.5, star: 163.8, pro: 299.99 }, true);
      await click(choose('star'));
      await until(`document.querySelector('${price('star')}').textContent==='GH₵163.80'`, 'Updated Star price');
      await click(choose('pro'));
      await until(`document.querySelector('${price('pro')}').textContent==='GH₵299.99'`, 'Updated Pro price');
      assert.equal(await evaluate('location.href'), page);
      assert.equal(subscriptionCheckouts.length, 0);
    });

    await test(`${theme} seller subscription missing price disables checkout without fallback`, async () => {
      await open(390, theme, 'default', 'missing');
      await click(choose('star'));
      assert(await evaluate(`document.querySelector('${price('star')}').textContent==='Price unavailable'&&document.querySelector('${checkout('star')}').disabled`));
      await click(choose('pro'));
      assert(await evaluate(`!document.querySelector('${checkout('pro')}').disabled`), 'Valid prices still allow checkout');
    });

    await test(`${theme} seller subscription expired Pro displays effective Default plan`, async () => {
      await open(390, theme, 'expired');
      const data = await snapshot();
      assert.equal(data.current, 'default');
      assert.deepEqual(data.cards.filter(tier => tier.visible && tier.current).map(tier => tier.id), ['default']);
    });
  }

  for (const plan of plans) {
    await test(`${plan} seller subscription checkout keeps existing server-owned payload`, async () => {
      await open(390, 'light');
      const before = subscriptionCheckouts.length;
      await click(choose(plan));
      await evaluate(`document.querySelector('${checkout(plan)}').scrollIntoView({block:'center'})`);
      await until(`(()=>{const button=document.querySelector('${checkout(plan)}'),r=button.getBoundingClientRect();return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`, 'Checkout is reachable above bottom navigation');
      await click(checkout(plan));
      await until(`document.querySelector('${checkout(plan)}').disabled`, 'Checkout disables duplicate submissions');
      await until(`document.querySelector('.seller-plan-payment-error')?.textContent==='Local checkout fixture: no payment was created.'`, 'Checkout error appears below plan cards');
      await until(`!document.querySelector('${checkout(plan)}').disabled`, 'Checkout is ready to retry');
      assert.equal(subscriptionCheckouts.length, before + 1);
      const body = subscriptionCheckouts.at(-1).body;
      assert.deepEqual(Object.keys(body).sort(), ['plan','purpose','requestId']);
      assert.equal(body.plan, plan);
      assert.equal(body.purpose, 'subscription');
      assert.match(body.requestId, /^[a-f\d-]{36}$/);
      await click('.seller-plan-keep');
      await until(`!document.querySelector('[data-seller-subscriptions]')`, 'Return to seller dashboard');
      assert.equal(subscriptionCheckouts.length, before + 1);
    });
  }
  await fs.writeFile(output + '/subscription-measurements.json', JSON.stringify(measurements,null,2) + '\n');
};
