import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryCustomerName} from '../src/lib/inventoryCustomer.ts';
import {emptyRentalWorkspace} from '../src/lib/rentalModel.ts';
import {emptyLifecycle} from '../src/lib/lifecycleModel.ts';
test('sold buyer names display without recreating a current rental association',()=>{
 const state=emptyRentalWorkspace();state.lifecycle=emptyLifecycle();
 state.customers=[{id:'buyer',kind:'person',name:'Example Buyer',email:'',phone:'',archived:true,legacyReservationIds:[]}];
 state.lifecycle.sales=[{id:'sale',asset_id:'asset',customer_id:'buyer',rental_id:null,sold_on:'2026-11-17',agreed_cents:0,currency:'USD',note:null}];
 const row={id:'asset',status:'Sold',current_customer:null};
 assert.equal(inventoryCustomerName(row,state),'Example Buyer');assert.equal(row.current_customer,null);
 assert.equal(inventoryCustomerName({...row,id:'unknown'},state),'Buyer unknown');
});
test('inventory display labels survive without fake customer bookings',()=>{
 for(const label of ['Owner','BATTERY TESTING','Example Renter']) assert.equal(inventoryCustomerName({id:'a',status:'Maintenance',current_customer:label},null),label);
 assert.equal(inventoryCustomerName({id:'a',status:'Available',current_customer:null},null),'');
});
