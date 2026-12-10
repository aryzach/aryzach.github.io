import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Window} from 'happy-dom';

const compiled=build({
 stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Admin from './src/pages/AdminReservations';createRoot(document.getElementById('root')).render(<Admin/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',
 define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{"VITE_SUPABASE_URL":"http://localhost","VITE_SUPABASE_PUBLISHABLE_KEY":"test"}'},
 plugins:[{name:'admin-loading-test',setup(b){
 const mocks:Record<string,string>={
 '@/components/Header':'export default()=>null;', '@/components/Footer':'export default()=>null;',
 '@/hooks/useSEO':'export const useSEO=()=>{};', '@/lib/runtime':'export const previewEnabled=false;',
 '@/integrations/supabase/client':'export const supabase={from:()=>({select:()=>({order:async()=>({data:[],error:null})})})};',
 '@/components/admin/CoreRecordsPanel':'export default({tab})=><p>Loaded {tab} records</p>;',
 '@/components/admin/CustomerInsights':'export const CustomerInsights=()=>null;',
 '@/components/admin/XeroSyncPanel':'export default()=>null;', '@/components/admin/XeroCustomerHistory':'export default()=>null;',
 '@/components/admin/StateMachinesPanel':'export default()=>null;', '@/components/admin/StripeStatusCard':'export const StripeStatusCard=()=>null;',
 };
 b.onResolve({filter:/^@\//},args=>mocks[args.path]?{path:args.path,namespace:'admin-mock'}:undefined);
 b.onLoad({filter:/.*/,namespace:'admin-mock'},args=>({contents:mocks[args.path],loader:'tsx',resolveDir:process.cwd()}));
 }}],
});
const tick=()=>new Promise(r=>setTimeout(r,100));
const empty={customers:[],rentals:[],assets:[],assignments:[]};
function windowForTest(){const w=new Window({url:'http://localhost/admin',settings:{enableJavaScriptEvaluation:true}});w.document.body.innerHTML='<div id="root"></div>';w.sessionStorage.setItem('sf-sauna-admin-pw','test');return w;}
const button=(w:Window,name:string)=>[...w.document.querySelectorAll('button')].find(b=>b.textContent?.trim()===name);

test('Customers and Rentals appear before data and workspace loads independently of slow inventory',async()=>{
 const w=windowForTest();let releaseInventory!:(v:unknown)=>void;let releaseCore!:(v:unknown)=>void;
 const inventory=new Promise(resolve=>{releaseInventory=resolve});const core=new Promise(resolve=>{releaseCore=resolve});const calls:string[]=[];
 w.fetch=(async(_url,init)=>{const action=JSON.parse(String(init?.body)).action;calls.push(action);let body:unknown={};if(action==='list_inventory')body=await inventory;if(action==='core_workspace')body=await core;return new w.Response(JSON.stringify(body),{status:200});}) as typeof w.fetch;
 try{
  w.eval((await compiled).outputFiles[0].text);await tick();
  assert.ok(button(w,'Customers'));assert.ok(button(w,'Rentals'));assert.ok(calls.includes('core_workspace'),'core read must start while inventory is pending');
  button(w,'Customers')!.click();await tick();assert.match(w.document.body.textContent!,/Loading customer and rental records/);
  releaseCore({workspace:empty});await tick();assert.match(w.document.body.textContent!,/Loaded customers records/);
  button(w,'Rentals')!.click();await tick();assert.match(w.document.body.textContent!,/Loaded rentals records/);
 }finally{releaseInventory({inventory:[]});releaseCore({workspace:empty});await tick();await w.happyDOM.close();}
});

test('failed workspace read keeps tabs visible and offers an independent retry',async()=>{
 const w=windowForTest();let coreReads=0;let inventoryReads=0;
 w.fetch=(async(_url,init)=>{const action=JSON.parse(String(init?.body)).action;if(action==='list_inventory')inventoryReads++;if(action==='core_workspace'){coreReads++;if(coreReads===1)return new w.Response(JSON.stringify({error:'Example temporary failure'}),{status:503});return new w.Response(JSON.stringify({workspace:empty}),{status:200});}return new w.Response('{}',{status:200});}) as typeof w.fetch;
 try{
  w.eval((await compiled).outputFiles[0].text);await tick();button(w,'Customers')!.click();await tick();
  assert.ok(button(w,'Rentals'));assert.ok(w.document.querySelector('[role="alert"]'));assert.ok(button(w,'Retry loading records'));
  button(w,'Retry loading records')!.click();await tick();
  assert.match(w.document.body.textContent!,/Loaded customers records/);assert.equal(coreReads,2);assert.equal(inventoryReads,1);
 }finally{await w.happyDOM.close();}
});
