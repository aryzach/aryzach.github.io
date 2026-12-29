import test from 'node:test';import assert from 'node:assert/strict';
import {installationPreference} from '../src/lib/installationPreference.ts';
test('signed preference replaces original request for display without claiming scheduling or rewriting either date',()=>{
 const signed={status:'Signed',date:'2027-03-06',variant:'march_2027'};
 assert.deepEqual(installationPreference('2027-02-06T00:00:00Z',signed),{date:'2027-03-06',source:'signed',conflict:true,earliest:'2027-03-21'});
 assert.equal(signed.date,'2027-03-06');
 assert.equal(installationPreference('2027-02-06T00:00:00Z',{...signed,status:'Draft Created'}).date,'2027-02-06');
 assert.equal(installationPreference(null,{...signed,date:'2027-03-21'}).conflict,false);
 assert.equal(installationPreference(null,{...signed,date:null}).date,null);
});
