import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Window} from 'happy-dom';
test('typing a booking search includes fulfilled and canceled bookings by default',async()=>{
 const compiled=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import BookingsPanel from './src/components/admin/BookingsPanel';const base={customerId:'c',version:1,installOn:null,saunaId:null,saunaCode:null,saunaTypeId:'indoor_infrared_standard',saunaType:'Indoor Infrared',source:'manual',legacyStatus:null,confirmationMode:null,confirmationNote:null,readiness:{agreement:false,deposit:false,photoId:false,numberedUnit:false,date:false},rentalId:null,rentalState:null,purpose:'rental',createdAt:'2026-10-17',holdDeadline:null,installAddress:null};const state={customers:[{id:'fulfilled-contact',name:'Archived Person',email:'Closed.Person@Example.com',phone:'+1 (415) 555-0123',archived:true},{id:'cancelled-contact',name:'Canceled Person',email:'cancelled@example.com',phone:'650-555-0199',archived:false}],rentals:[],assets:[],assignments:[],bookings:[{...base,id:'open',customerName:'Open Customer',state:'requested'},{...base,id:'closed',customerId:'fulfilled-contact',customerName:'Match Fulfilled',state:'fulfilled'},{...base,id:'canceled',customerId:'cancelled-contact',customerName:'Match Canceled',state:'cancelled'}]};createRoot(document.getElementById('root')).render(<BookingsPanel state={state} onRefresh={async()=>{}} onRentals={()=>{}}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'}});
 const w=new Window({url:'http://localhost',settings:{enableJavaScriptEvaluation:true}});w.document.body.innerHTML='<div id="root"></div>';
 const tick=()=>new Promise(r=>setTimeout(r,70));
 try{
  w.eval(compiled.outputFiles[0].text);await tick();
  const d=w.document;assert.match(d.body.textContent!,/Open Customer/);assert.doesNotMatch(d.body.textContent!,/Match Fulfilled/);
  const input=d.querySelector<HTMLInputElement>('input[aria-label="Search bookings"]')!;
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value')!.set!.call(input,'Match');input.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();
  assert.equal(d.querySelector<HTMLSelectElement>('select[aria-label="Filter booking state"]')!.value,'all');
  assert.match(d.body.textContent!,/Match Fulfilled/);assert.match(d.body.textContent!,/Match Canceled/);assert.doesNotMatch(d.body.textContent!,/Open Customer/);
  const search=async(value:string)=>{Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new w.Event('input',{bubbles:true}));await tick();};
  for(const query of [' CLOSED.PERSON@example.COM ','4155550123','(415) 555-0123']){
   await search(query);assert.match(d.body.textContent!,/Match Fulfilled/);assert.doesNotMatch(d.body.textContent!,/Match Canceled/);assert.doesNotMatch(d.body.textContent!,/Open Customer/);
  }
  await search('5550199');assert.match(d.body.textContent!,/Match Canceled/);assert.doesNotMatch(d.body.textContent!,/Match Fulfilled/);
  const filter=d.querySelector<HTMLSelectElement>('select[aria-label="Filter booking state"]')!;
  filter.value='open';filter.dispatchEvent(new w.Event('change',{bubbles:true}));await tick();assert.match(d.body.textContent!,/No bookings match/);
  await search('nobody@example.com');assert.match(d.body.textContent!,/No bookings match/);
  await search('');assert.match(d.body.textContent!,/Open Customer/);assert.match(d.body.textContent!,/Match Fulfilled/);assert.match(d.body.textContent!,/Match Canceled/);

 }finally{await w.happyDOM.close();}
});
