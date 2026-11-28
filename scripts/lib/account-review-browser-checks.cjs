const assert = require('node:assert/strict');

module.exports = async ({ viewport, load, evaluate, until, test, capture, command, pause, accountReviewPosts, reviewAccount }) => {
  const modal = 'dialog[aria-label="Propose account review"]';
  const input = selector => `${modal} ${selector}`;
  const click = async selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const press = async (key, windowsVirtualKeyCode) => {
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode });
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode });
  };
  const type = async (selector, value) => {
    const focused = await evaluate(`(()=>{const field=document.querySelector(${JSON.stringify(input(selector))});field.focus();return document.activeElement===field;})()`);
    assert(focused, `The review field ${selector} receives keyboard focus`);
    await command('Input.insertText', { text: value });
  };
  const open = async (ready, width, theme) => {
    await viewport(width, 850);
    await load('/#/admin/dashboard', theme, false, { role: 'admin', setup: ready ? 'review-ready' : 'review-building', selector: '.admin-dashboard main' });
    if (width < 1024) {
      await click('nav[data-portal-navigation="mobile"] [data-navigation-id="more"]');
      await until(`!!document.querySelector('[data-portal-navigation="menu"] [data-navigation-id="user_accounts"]')`, 'Accounts link in More');
      await click('[data-portal-navigation="menu"] [data-navigation-id="user_accounts"]');
    } else {
      await click('#admin-dashboard-sidebar [data-navigation-id="user_accounts"]');
    }
    const row = `[data-primary-account="${reviewAccount.id}"] button`;
    await until(`!!document.querySelector('${row}')`, 'Account directory loads');
    await click(row);
    const treeButton = 'dialog[aria-label="Registered account tree"] li button';
    await until(`!!document.querySelector('${treeButton}')`, 'Account tree opens');
    await click(treeButton);
    await until(`document.querySelector('${modal}')?.open`, 'Account review dialog opens over the tree');
  };

  await test('account review draft accepts typing with an incomplete administrator roster', async () => {
    const before = accountReviewPosts.length;
    await open(false, 1440, 'light');
    await until(`document.querySelector('${input('[role="status"]')}')?.textContent.includes('2 of 5 active administrators')`, 'Dialog explains the required roster');
    await type('textarea', 'Draft reason for review');
    await evaluate(`document.querySelector('${input('select')}').focus()`);
    await press('ArrowDown', 40);
    await until(`document.querySelector('${input('select')}').value==='restrict'`, 'Action selection accepts keyboard input');
    await click(input('input[type="checkbox"]'));
    assert(await evaluate(`document.querySelector('${input('input[type="checkbox"]')}').checked`));
    assert(await evaluate(`document.querySelector('${input('textarea')}').value==='Draft reason for review'`));
    assert(await evaluate(`document.querySelector('${input('input[type="password"]')}').disabled&&document.querySelector('${input('fieldset button')}').disabled`));
    await evaluate(`document.querySelector('${input('form')}').requestSubmit()`);
    await pause(150);
    assert.equal(accountReviewPosts.length, before, 'An incomplete roster sends no proposal');
    await capture('1440-light-account-review-draft');
  });

  await test('account review submits a fixture after all five administrators are ready', async () => {
    const before = accountReviewPosts.length;
    await open(true, 390, 'dark');
    await until(`!document.querySelector('${input('input[type="password"]')}').disabled`, 'Approval key is available with the full roster');
    await type('textarea', 'Review reason for a fixture account');
    await type('input[type="password"]', 'local-review-fixture-key');
    await until(`!document.querySelector('${input('fieldset button')}').disabled`, 'Valid review enables Submit');
    await click(input('fieldset button'));
    await until(`!document.querySelector('${modal}')`, 'Fixture submission closes the editor');
    assert.deepEqual(accountReviewPosts.slice(before), [{ ready: true, keyMatches: true, draft: {
      targetId: reviewAccount.id, targetRole: 'user', action: 'ban', reason: 'Review reason for a fixture account',
      features: [], duration: { amount: 24, unit: 'hours' },
    } }]);
  });

  await test('account review marks a submitted deletion and prompts before a duplicate', async () => {
    const before = accountReviewPosts.length;
    await open(false, 390, 'dark');
    await evaluate(`(()=>{const action=document.querySelector('${input('select')}');action.value='delete';action.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await until(`document.querySelector('${modal}')?.textContent.includes('Affected portals')`, 'Deletion review loads with two keyed administrators');
    await type('textarea', 'Fixture erasure reason');
    await type('input[type="password"]', 'local-review-fixture-key');
    await until(`!document.querySelector('${input('fieldset button')}').disabled`, 'Valid deletion review enables Submit');
    await click(input('fieldset button'));
    await until(`!document.querySelector('${modal}')`, 'Deletion request closes the editor');
    await until(`document.querySelector('[data-primary-account="${reviewAccount.id}"]')?.textContent.includes('Account under review')`, 'Directory displays the pending request');
    await click('dialog[aria-label="Registered account tree"] li button');
    await until(`document.querySelector('${modal}')?.textContent.includes('already under a deletion review')`, 'The account review prompt names the pending deletion');
    assert.equal(await evaluate(`document.querySelector('${input('input[type="password"]')}')`),null);
    assert.equal(accountReviewPosts.length,before+1);
  });

  await test('account review identifies a pending ban in the light theme', async () => {
    reviewAccount.pendingReview = 'ban';
    await open(true, 1440, 'light');
    await until(`document.querySelector('${modal}')?.textContent.includes('already under a ban review')`, 'The review prompt names the pending ban');
    assert.equal(await evaluate(`document.querySelector('${input('textarea')}')`),null);
    await capture('1440-light-account-pending-ban');
    reviewAccount.pendingReview = null;
  });
};
