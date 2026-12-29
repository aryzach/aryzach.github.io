import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lifecycleDatabase} from './helpers/lifecycleDatabase.ts';
import {syncSaunaAfterContract,assignSoonestSauna} from '../supabase/functions/_shared/assignSauna.ts';

test('March signing routes through the stored-contract allocator without ordinary fallback',async()=>{
 let calls=0;
 const client={rpc:async(name:string,args:unknown)=>{calls++;assert.equal(name,'assign_signed_march_sauna');assert.deepEqual(args,{p_contract_id:'contract'});return {data:{reason:'no_incoming_v3_available'},error:null};},from(){throw Error('Ordinary fallback must not run');}};
 await syncSaunaAfterContract(client,'booking','outdoor',{contractId:'contract',pricingVariant:'march_2027'});
 assert.equal(calls,1);
});

test('ordinary automation excludes occupied units with stale dates and invalid inbound dates',async()=>{
 const rows=[{id:'stale',status:'Installed',current_customer_id:'other',available_date:'2025-10-30'},{id:'inbound',status:'Incoming',incoming_eta:'2027-03-20',available_date:'2027-03-20'}];
 const client={from(table:string){const q={select(){return q;},or:async()=>({data:[],error:null}),eq(){return q;},in(){return q;},contains(){return q;},is(){return q;},maybeSingle:async()=>({data:{style:'traditional',model_key:'standard',location:'outdoor'}}),then(resolve:(v:unknown)=>unknown){return Promise.resolve({data:rows}).then(resolve);}};return q;}};
 assert.equal((await assignSoonestSauna(client,{id:'booking',sauna_type_id:'outdoor'})).reason,'no_eligible_sauna');
});

test('March allocator selects inbound V3 atomically, preserves occupied custody and manual allocations, and waits on unavailable stock',async()=>{
 const db=await lifecycleDatabase();
 const scalar=async(sql:string,params:unknown[]=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
 try{
  await db.exec('create unique index on waitlist_entries(reservation_id)');
  await db.exec(readFileSync('tests/fixtures/v3-taxonomy-baseline.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261229005054_add_v3_inventory_model.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261229062158_route_march_contracts_to_inbound_v3.sql','utf8'));
  await db.exec("insert into sauna_types(id,name,description,placement,reservation_fee_cents,stripe_payment_link,location,style,model_key) values('march-indoor','Indoor Traditional','Synthetic','indoor',0,'https://example.invalid','indoor','traditional','standard'),('march-outdoor','Outdoor Traditional','Synthetic','outdoor',0,'https://example.invalid','outdoor','traditional','standard')");
  await db.exec('grant select on contracts,reservations,sauna_inventory,sauna_types,reservation_events to service_role;grant update on reservations,sauna_inventory to service_role;grant insert on reservation_events to service_role');
  const makeBooking=async()=>{
   const customer=crypto.randomUUID();await db.query("insert into customer_profiles(id,display_name) values($1,'Synthetic customer')",[customer]);
   return await scalar("select rental_lifecycle_command($1,'manual_reservation',$2)",[crypto.randomUUID(),JSON.stringify({customerId:customer,sourceKey:crypto.randomUUID(),historical:false,saunaTypeId:'march-outdoor'})]) as {reservationId:string};
  };
  const asset=async(code:string,model='v3',status='Incoming')=>{
   const id=crypto.randomUUID();await db.query("insert into sauna_inventory(id,unit_code,model_key,locations,style,status,condition_state,incoming_eta,available_date) values($1,$2,$3,ARRAY['indoor','outdoor'],'traditional',$4,'ready','2027-03-20','2027-03-21')",[id,code,model,status]);return id;
  };
  const contract=async(bid:string,day='2027-03-24',status='Signed')=>{
   const id=crypto.randomUUID();await db.query("insert into contracts(id,reservation_id,status,signed_at,preferred_installation_date,agreement_version_id,customer_legal_name,email,sauna_type,placement,commitment_months,monthly_price,delivery_fee,security_deposit,rental_summary_snapshot) values($1,$2,$3,now(),$4,gen_random_uuid(),'Synthetic customer','test@example.invalid','Outdoor Traditional','outdoor',12,400,0,2500,'{\"pricing_variant\":\"march_2027\"}')",[id,bid,status,day]);return id;
  };
  const call=async(id:string)=>{await db.exec('set role service_role');try{return await scalar('select assign_signed_march_sauna($1)',[id]) as Record<string,unknown>;}finally{await db.exec('reset role');}};
  const first=await makeBooking(),incoming=await asset('064'),old=await asset('050','v2_cedar','Available');
  await db.query("update sauna_inventory set future_customer_id=$1,future_customer='Synthetic' where id=$2",[first.reservationId,old]);
  const cid=await contract(first.reservationId);
  assert.equal((await call(cid)).assetId,incoming);
  assert.equal(await scalar('select future_customer_id from sauna_inventory where id=$1',[old]),null);
  assert.equal(await scalar('select status from sauna_inventory where id=$1',[incoming]),'Incoming');
  assert.equal((await call(cid)).assetId,incoming);
  assert.equal(await scalar('select count(*)::integer from sauna_inventory where future_customer_id=$1',[first.reservationId]),1);
  const second=await makeBooking();assert.equal((await call(await contract(second.reservationId))).reason,'no_incoming_v3_available');
  assert.equal(await scalar('select sauna_inventory_id from reservations where id=$1',[second.reservationId]),null);
  assert.equal((await call(await contract((await makeBooking()).reservationId,'2027-03-06'))).reason,'arrival_date_conflict');
  const manual=await makeBooking(),manualUnit=await asset('OTHER','v2_cedar','Available');
  await scalar("select booking_command($1,'allocate',$2)",[crypto.randomUUID(),JSON.stringify({id:manual.reservationId,version:1,assetId:manualUnit,installOn:'2027-03-24'})]);
  assert.equal((await call(await contract(manual.reservationId))).reason,'manual_assignment_conflict');
  assert.equal(await scalar('select future_customer_id::text from sauna_inventory where id=$1',[manualUnit]),manual.reservationId);
  await assert.rejects(call(await contract((await makeBooking()).reservationId,'2027-03-24','Draft')),/signed March/);
  assert.equal(await scalar("select has_function_privilege('anon','assign_signed_march_sauna(uuid)','EXECUTE')"),false);
 }finally{await db.close();}
});
