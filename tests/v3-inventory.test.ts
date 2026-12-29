import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lifecycleDatabase} from './helpers/lifecycleDatabase.ts';

test('V3 retains its model and can be reserved indoors or outdoors after inbound',async()=>{
 const db=await lifecycleDatabase();
 const scalar=async(sql:string,params:unknown[]=[])=>Object.values((await db.query(sql,params)).rows[0])[0];
 try{
  await db.exec(readFileSync('tests/fixtures/v3-taxonomy-baseline.sql','utf8'));
  const before=await scalar("select jsonb_agg(to_jsonb(i)) from sauna_inventory i");
  await db.exec(readFileSync('supabase/migrations/20261229005054_add_v3_inventory_model.sql','utf8'));
  assert.deepEqual(await scalar("select jsonb_agg(to_jsonb(i)) from sauna_inventory i"),before);
  await db.exec("insert into sauna_types(id,name,description,placement,reservation_fee_cents,stripe_payment_link,location,style,model_key) values('v3-indoor','Indoor Traditional','Synthetic','indoor',0,'https://example.invalid','indoor','traditional','standard'),('v3-outdoor','Outdoor Traditional','Synthetic','outdoor',0,'https://example.invalid','outdoor','traditional','standard')");
  const customer=crypto.randomUUID();
  await db.query("insert into customer_profiles(id,display_name) values($1,'Synthetic V3 customer')",[customer]);
  for(const location of ['indoor','outdoor']){
   const asset=crypto.randomUUID();
   await db.query("insert into sauna_inventory(id,unit_code,model_key,locations,style,status,condition_state,incoming_eta,available_date) values($1,$2,'v3',ARRAY['indoor','outdoor'],'traditional','Incoming','ready',current_date+10,current_date+11)",[asset,'V3-'+location]);
   assert.equal(await scalar('select model from sauna_inventory where id=$1',[asset]),'v3');
   assert.equal(await scalar('select next_available_date is not null from public_sauna_availability where sauna_type_id=$1',['v3-'+location]),true);
   const booking=await scalar("select rental_lifecycle_command($1,'manual_reservation',$2)",[crypto.randomUUID(),JSON.stringify({customerId:customer,sourceKey:crypto.randomUUID(),historical:false,saunaTypeId:'v3-'+location})]) as {reservationId:string};
   const version=()=>scalar('select booking_version from reservations where id=$1',[booking.reservationId]);
   const installOn=await scalar("select (current_date+11)::text");
   const payload={id:booking.reservationId,assetId:asset,version:await version(),installOn,reason:'Synthetic manual confirmation'};
   await scalar("select booking_command($1,'confirm',$2)",[crypto.randomUUID(),JSON.stringify(payload)]);
   assert.equal(await scalar('select booking_state from reservations where id=$1',[booking.reservationId]),'confirmed');
   assert.equal(await scalar('select future_customer_id::text from sauna_inventory where id=$1',[asset]),booking.reservationId);
   assert.equal(await scalar('select status from sauna_inventory where id=$1',[asset]),'Incoming');
  }
  assert.equal(await scalar("select has_function_privilege('anon','booking_command(uuid,text,jsonb)','EXECUTE')"),false);
  assert.equal(await scalar("select has_function_privilege('authenticated','booking_command(uuid,text,jsonb)','EXECUTE')"),false);
 }finally{await db.close();}
});
