import test from 'node:test';
import assert from 'node:assert/strict';
import { approvedMonthlyRate, currentRentalTier } from '../supabase/functions/_shared/currentRentalRates.ts';

const options = [{months:12, monthly_price:250, install_fee:0, owner_approved:true, sauna_type_id:'outdoor_infrared_standard'}];
test('owner-approved booking rate overrides only its exact model and term', () => {
 assert.equal(approvedMonthlyRate(options,12,'outdoor_infrared_standard'),250);
 assert.equal(approvedMonthlyRate(options,6,'outdoor_infrared_standard'),null);
 assert.equal(approvedMonthlyRate(options,24,'outdoor_infrared_standard'),null);
 assert.equal(approvedMonthlyRate(options,12,'indoor_infrared_standard'),null);
 assert.equal(approvedMonthlyRate(options,12,'outdoor_infrared_standard','february_2027'),null);
 assert.deepEqual(currentRentalTier(12,'outdoor_infrared_standard'),{monthly:300,installFee:0});
 assert.equal(250*12,3000);
});
test('legacy custom prices and ambiguous or malformed approvals cannot override the catalog', () => {
 for (const value of [null,{},[{...options[0],owner_approved:false}],[{...options[0],owner_approved:undefined}],[{...options[0],monthly_price:'250'}],[{...options[0],monthly_price:-1}],[{...options[0],monthly_price:250.5}],[...options,...options]]) {
  assert.equal(approvedMonthlyRate(value,12,'outdoor_infrared_standard'),null);
 }
});

test('agreement configuration shows the approved 12-month rate and selected monthly total', async () => {
 const {build}=await import('esbuild'); const {Window}=await import('happy-dom');
 const compiled=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{RentalAgreementSheet}from'./src/components/contract/RentalAgreementSheet';createRoot(document.getElementById('root')).render(<RentalAgreementSheet open={true} onOpenChange={()=>{}} reservationId="example" token="example"/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'approved-rate-fixture',setup(b){
 b.onResolve({filter:/^@\/integrations\/supabase\/client$/},()=>({path:'fixture',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`export const supabase={functions:{invoke:async()=>({data:{reservation:{first_name:'Example',last_name:'Customer',sauna_type_id:'outdoor_infrared_standard',rental_pricing_version:2,owner_approved_pricing_options:${JSON.stringify(options)},custom_pricing_options:[{months:6,monthly_price:400,install_fee:0},{months:12,monthly_price:250,install_fee:0},{months:24,monthly_price:200,install_fee:0}]},contract:null},error:null})}};`,loader:'js'}));
 }}]});
 const w=new Window({url:'http://localhost',settings:{enableJavaScriptEvaluation:true}});
 const errors:unknown[]=[];w.addEventListener('error',e=>errors.push(e.error));
 w.fetch=(()=>Promise.reject(new Error('Network disabled'))) as typeof w.fetch;
 w.document.body.innerHTML='<div id="root"></div>';
 try {
  w.eval(compiled.outputFiles[0].text); await new Promise(r=>setTimeout(r,200));
  const tier=[...w.document.querySelectorAll('button')].find(e=>/12 months/.test(e.textContent||''));
  assert.ok(tier,w.document.body.innerHTML);assert.match(tier.textContent!,/\$250/);tier.click();
  await new Promise(r=>setTimeout(r,100));
  assert.match(w.document.body.textContent!,/Monthly rental\s*\$250/);
  assert.deepEqual(errors,[]);
 } finally {await w.happyDOM.close();}
});
