import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {androidSellerAccountOnly} from '../src/lib/sellerBilling.js';

// Render the real component with its CSS excluded from this markup-only test.
// Theme/layout behavior is exercised separately in a real browser/WebView.
const compiled=await build({entryPoints:['src/components/SellerSubscriptionPlans.tsx'],bundle:true,write:false,format:'cjs',platform:'node',packages:'external',loader:{'.css':'empty'}});
const compiledModule={exports:{} as any};
new Function('module','exports','require',compiled.outputFiles[0].text)(compiledModule,compiledModule.exports,createRequire(import.meta.url));
const SellerSubscriptionPlans=compiledModule.exports.default;

test('seller digital billing restriction is limited to the native Android app',()=>{
  assert.equal(androidSellerAccountOnly(true,'android'),true);
  assert.equal(androidSellerAccountOnly(false,'android'),false);
  assert.equal(androidSellerAccountOnly(false,'web'),false);
  assert.equal(androidSellerAccountOnly(true,'ios'),false);
});

test('existing Android seller plans render benefits without checkout controls or purchase links',()=>{
  for(const plan of ['default','star','pro'] as const) {
    const html=renderToStaticMarkup(<SellerSubscriptionPlans currentPlan={plan} prices={{default:0,star:30,pro:60}} accountOnly busy={false} onChoose={()=>{throw Error('No Android purchase');}} onKeep={()=>{}}/>);
    assert.deepEqual([...html.matchAll(/data-plan-id="([^"]+)"/g)].map(match=>match[1]),[plan]);
    assert.ok(html.includes('Plan limits'));
    assert.ok(html.includes('Back to my store'));
    assert.doesNotMatch(html,/data-subscription-checkout|data-subscription-price|<a\b|data-seller-plan-select/);
    assert.ok(html.includes('not available in this Android app'));
  }
});

test('website subscription choices and administrator prices remain available',()=>{
  const html=renderToStaticMarkup(<SellerSubscriptionPlans currentPlan="default" prices={{default:0,star:37,pro:71}} busy={false} onChoose={()=>{}} onKeep={()=>{}}/>);
  assert.deepEqual([...html.matchAll(/data-subscription-checkout="([^"]+)"/g)].map(match=>match[1]),['default','star','pro']);
  assert.ok(html.includes('GH₵0.00')&&html.includes('GH₵37.00')&&html.includes('GH₵71.00'));
});
