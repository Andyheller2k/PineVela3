/** Actual built pages, synthetic loopback accounts; no hosted auth or writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

module.exports = async ({ viewport, load, evaluate, until, test, capture, command, pause, productRoutes, output }) => {
  const results = [];
  const pages = productRoutes.filter(p => ['primary dashboard', 'resident dashboard', 'manager dashboard', 'staff dashboard', 'administrator dashboard'].includes(p.name));
  const state = () => evaluate(`(()=>{
    const aside=[...document.querySelectorAll('aside[data-portal-navigation="sidebar"]')].find(e=>e.getClientRects().length),main=document.querySelector('main');
    const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,cx:r.x+r.width/2,cy:r.y+r.height/2}},paint=e=>{const s=getComputedStyle(e);return{background:s.backgroundColor,gradient:s.backgroundImage,color:s.color,blur:s.backdropFilter}};
    const glyph=b=>b.querySelector('.pv-sidebar-icon > svg:not(.pv-sidebar-lock)');
    const toggle=aside?.querySelector('[data-sidebar-toggle]'),selection=aside?.querySelector('[aria-current="page"]');
    const highlight=selection?.querySelector('.pv-sidebar-underline'),label=selection?.querySelector('.pv-sidebar-label');
    return{aside:aside?rect(aside):null,main:main?rect(main):null,compact:aside?.dataset.sidebarCollapsed,stored:localStorage.getItem('pinevela_navigation_layout'),overflow:document.documentElement.scrollWidth>innerWidth+1,
      topBars:document.querySelectorAll('[data-portal-navigation="top"]').length,focusOnToggle:document.activeElement===toggle,expanded:toggle?.getAttribute('aria-expanded'),
      selection:selection?{id:selection.dataset.navigationId,rect:rect(selection),paint:paint(selection),icon:{...paint(glyph(selection)),...rect(glyph(selection))},label:label?{...paint(label),...rect(label)}:null}:null,
      surface:aside?paint(aside):null,highlight:highlight?{...rect(highlight),...paint(highlight)}:null,
      controls:[...aside?.querySelectorAll('.pinevela-brand-mark, [data-sidebar-toggle] > svg, .pv-sidebar-footer > * > svg')||[]].map(rect),
      ids:[...aside?.querySelectorAll('[data-navigation-id]')||[]].map(b=>{
        const label=b.querySelector('.pv-sidebar-label');
        return {id:b.dataset.navigationId,disabled:b.disabled,icon:rect(glyph(b)),row:rect(b),label:label?rect(label):null,name:b.getAttribute('aria-label'),tooltip:b.title};
      })};
  })()`);
  const checkPalette = (s, theme, compact = false) => {
    const light = theme === 'light';
    const accent = light ? 'rgb(0, 53, 102)' : 'rgb(255, 214, 10)';
    assert.equal(s.surface.background, light ? 'rgba(255, 255, 255, 0.8)' : 'rgba(0, 53, 102, 0.88)');
    assert.match(s.surface.blur, /blur\(10px\)/);
    assert.equal(s.highlight?.background, accent);
    assert.equal(s.selection.paint.background, 'rgba(0, 0, 0, 0)');
    assert.equal(s.selection.paint.gradient, 'none');
    assert.equal(s.selection.icon.color, accent);
    assert.equal(s.highlight.h, 2);
    assert(s.highlight.y >= s.selection.icon.bottom && s.highlight.bottom <= s.selection.rect.bottom, 'The line sits beneath the icon and within the button');
    if (compact) assert.equal(s.selection.label, null);
    else {
      assert.equal(s.selection.label.color, accent);
      assert(s.highlight.y >= s.selection.label.bottom && s.highlight.x <= s.selection.icon.x &&
        aligns(s.highlight.right, s.selection.label.right) && s.highlight.w < s.selection.rect.w,
        'The underline spans the icon and label within the active row');
    }
  };
  const aligns = (a, b) => Math.abs(a - b) <= 1;
  const sidebarSettled = compact => `(()=>{
    const sidebar=document.querySelector('.pv-${compact ? 'compact' : 'expanded'}-sidebar:not([data-sidebar-transitioning])');
    const highlight=sidebar?.querySelector('.pv-sidebar-underline');
    return highlight&&getComputedStyle(highlight).transform==='none';
  })()`;
  const clickToggle = async () => {
    const point = await evaluate(`(()=>{const b=[...document.querySelectorAll('[data-sidebar-toggle]')].find(e=>e.getClientRects().length);const r=b.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  };
  const loadPage = async (p, width, theme, height = 900) => {
    await viewport(width, height); await load(p.route, theme, false, p);
    await evaluate(`document.querySelector('dialog[aria-label="Welcome to PineVela"] [aria-label="Close dialog"]')?.click()`);
    await evaluate('document.fonts.ready'); await pause(80);
  };
  for (const width of [1024, 1440]) for (const theme of ['light', 'dark']) for (const page of pages) await test(`${width}px ${theme} compact sidebar: ${page.name}`, async () => {
    await loadPage(page, width, theme);
    await until(sidebarSettled(false), 'Initial sidebar and selected row settle');
    const before = await state(); assert.equal(before.compact, 'false');
    checkPalette(before, theme);
    assert(before.ids.every(b => aligns(b.icon.cx, before.ids[0].icon.cx) && b.label.x > b.icon.right), 'Expanded rows have a shared icon column and neighboring labels');
    await clickToggle();
    await until(`${sidebarSettled(true)}&&localStorage.getItem('pinevela_navigation_layout')==='compact'`, 'Compact sidebar');
    const compact = await state();
    assert.equal(compact.topBars, 0); assert.equal(compact.compact, 'true'); assert.equal(compact.expanded, 'false');
    assert(compact.focusOnToggle, 'The layout toggle retains keyboard focus');
    assert(compact.aside.w <= 110 && compact.aside.w >= 90 && compact.aside.x >= 0, 'Compact navigation remains at the left side');
    assert(compact.main.x >= compact.aside.right - 1, 'Content is beside the rail');
    assert(compact.main.w > before.main.w + 100, 'Minimizing frees useful content width');
    assert(!compact.overflow && compact.aside.bottom <= 901);
    assert(compact.ids.length >= 3, 'Destinations remain available');
    checkPalette(compact, theme, true);
    assert.equal(compact.controls.length, 4);
    assert([...compact.ids.map(b => b.icon), ...compact.controls].every(r => aligns(r.cx, compact.aside.cx)), 'All rail destinations and controls share the sidebar center line');
    assert(compact.ids.every(b => b.label === null && b.row.h <= 56 && b.tooltip && b.tooltip === b.name), 'Icon-only rows stay compact and keep their full names and tooltips');
    assert.equal(compact.highlight.w, 26);
    assert(aligns(compact.highlight.cx, compact.selection.icon.cx), 'The underline is centered beneath the selected icon');
    if (page.name === 'manager dashboard') {
      assert(compact.ids.filter(b => ['overview', 'properties', 'blocks', 'staff', 'maintenance', 'meetings'].includes(b.id)).every(b => b.disabled), 'Pending property locks survive minimizing');
      assert(compact.ids.filter(b => ['settings', 'registration', 'notifications'].includes(b.id)).every(b => !b.disabled), 'Account settings, registration and alerts stay available');
      await evaluate(`document.querySelector('.pv-compact-sidebar [data-navigation-id="blocks"]').click()`);
      assert.equal((await state()).selection?.id, compact.selection?.id, 'A disabled destination cannot change tabs');
    }
    const settingsId = page.name === 'primary dashboard' ? 'options' : 'settings';
    await evaluate(`(()=>{const b=document.querySelector('.pv-compact-sidebar [data-navigation-id="${settingsId}"]');b.scrollIntoView({block:'nearest'});b.click()})()`);
    await until(`document.querySelector('.pv-compact-sidebar [data-navigation-id="${settingsId}"]')?.getAttribute('aria-current')==='page'`, 'Account settings selected');
    const selectedIcon = await evaluate(`(()=>{const b=document.querySelector('.pv-compact-sidebar [aria-current="page"]'),r=b.querySelector('.pv-sidebar-icon').getBoundingClientRect(),rail=b.closest('nav').getBoundingClientRect();return{fullyVisible:r.top>=rail.top-1&&r.bottom<=rail.bottom+1,clickable:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b}})()`);
    assert(selectedIcon.fullyVisible && selectedIcon.clickable, 'The selected icon remains fully visible and clickable in the rail');
    await evaluate(`document.querySelector('[role="group"][aria-label="Appearance theme"] [role="switch"]').click()`);
    await until(`document.documentElement.dataset.theme==='${theme === 'light' ? 'dark' : 'light'}'`, 'Live theme switch');
    await until(sidebarSettled(true), 'Underline transition settles');
    checkPalette(await state(), theme === 'light' ? 'dark' : 'light', true);
    await evaluate(`document.querySelector('[role="group"][aria-label="Appearance theme"] [role="switch"]').click()`);
    await until(`document.documentElement.dataset.theme==='${theme}'`, 'Original theme restored');
    if (width === 1440) await capture(`1440-${theme}-compact-sidebar-${page.name.replaceAll(' ', '-')}`);
    await command('Page.reload');
    await until(`!!document.querySelector('.pv-compact-sidebar')`, 'Compact preference survives reload');
    // Expand with the keyboard, then minimize again for a pointer/keyboard cycle.
    await evaluate(`document.querySelector('.pv-compact-sidebar [data-sidebar-toggle]').focus()`);
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await until(`${sidebarSettled(false)}&&localStorage.getItem('pinevela_navigation_layout')==='sidebar'`, 'Expanded sidebar restored');
    const expanded = await state(); assert.equal(expanded.aside.w, before.aside.w); assert.equal(expanded.main.w, before.main.w); assert(expanded.focusOnToggle); assert.equal(expanded.expanded, 'true');
    checkPalette(expanded, theme);
    results.push({ width, theme, page: page.name, before, compact, expanded, selectedIcon });
  });
  for (const page of [pages[0], pages.find(p => p.name === 'administrator dashboard')]) await test(`1024px compact sidebar short screen and legacy preference: ${page.name}`, async () => {
    await loadPage(page, 1024, 'dark', 600);
    await evaluate(`localStorage.setItem('pinevela_navigation_layout','top')`); await command('Page.reload');
    await until(`!!document.querySelector('.pv-compact-sidebar')&&localStorage.getItem('pinevela_navigation_layout')==='compact'`, 'Legacy top preference becomes a side rail');
    assert.equal((await state()).topBars, 0);
    const scroll = await evaluate(`(()=>{const n=document.querySelector('.pv-sidebar-list'),last=n.querySelector('button:last-child');last.scrollIntoView({block:'nearest'});const r=last.getBoundingClientRect(),f=document.querySelector('.pv-sidebar-footer').getBoundingClientRect();return{scrollTop:n.scrollTop,bottom:r.bottom,footerTop:f.top,footerBottom:f.bottom,height:innerHeight}})()`);
    assert(scroll.bottom <= scroll.footerTop + 1 && scroll.footerBottom <= scroll.height, 'All destinations scroll above the reachable footer');
    await capture(`1024-short-${page.name.replaceAll(' ', '-')}`);
    results.push({ page: page.name, shortScreen: true, ...scroll });
  });
  for (const theme of ['light', 'dark']) await test(`1024px ${theme} approved manager sidebar underline`, async () => {
    const manager = pages.find(page => page.name === 'manager dashboard');
    await loadPage({ ...manager, setup: 'manager-approved' }, 1024, theme, 620);
    await until(sidebarSettled(false), 'Manager overview loads with the desktop underline');
    const overview = await state();
    assert.equal(overview.selection.id, 'overview');
    assert.equal(overview.ids.find(item => item.id === 'overview').disabled, false);
    checkPalette(overview, theme);
    for (const [tab, compact] of [['blocks', false], ['settings', true]]) {
      if (compact) await clickToggle();
      await until(sidebarSettled(compact), 'Manager sidebar geometry settles');
      await evaluate(`document.querySelector('#manager-dashboard-sidebar [data-navigation-id="${tab}"]').click()`);
      await until(`document.querySelector('#manager-dashboard-sidebar [aria-current="page"]')?.dataset.navigationId==='${tab}'&&${sidebarSettled(compact)}`, 'The manager underline follows the selected tab');
      const selected = await state();
      assert.equal(selected.selection.id, tab);
      checkPalette(selected, theme, compact);
      assert(await evaluate(`(()=>{const line=document.querySelector('#manager-dashboard-sidebar .pv-sidebar-underline'),bounds=line.getBoundingClientRect(),nav=line.closest('nav').getBoundingClientRect();return bounds.top>=nav.top&&bounds.bottom<=nav.bottom+1;})()`), 'The manager underline stays within the visible navigation');
      await capture(`1024-${theme}-approved-manager-${tab}-underline`);
    }
  });
  await fs.writeFile(output + '/compact-sidebar-measurements.json', JSON.stringify({ passed: true, syntheticLoopbackFixtures: true, productionWrites: 0, results }, null, 2) + '\n');
};
