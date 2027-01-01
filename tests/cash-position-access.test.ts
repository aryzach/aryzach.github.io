import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const compiled = await build({ entryPoints: ['supabase/functions/_shared/xeroCashPosition.ts'], bundle: true, write: false, platform: 'node', format: 'esm', plugins: [{ name: 'synthetic-token', setup(b) {
  b.onResolve({ filter: /^\.\/server\.ts$/ }, () => ({ path: 'server', namespace: 'synthetic' }));
  b.onLoad({ filter: /.*/, namespace: 'synthetic' }, () => ({ contents: `export async function activeToken(){return{row:{selected_tenant_id:'8ea25f91-2a7f-4ba4-9eb1-7abe8582cfd4'},token:{access_token:'synthetic'}};}` }));
} }] });
const { readCashPosition } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const db = (tenant: string, scopes: string[]) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { selected_tenant_id: tenant, granted_scopes: scopes }, error: null }) }) }) }) });
const tenant = '8ea25f91-2a7f-4ba4-9eb1-7abe8582cfd4';
const scopes = ['accounting.reports.balancesheet.read', 'accounting.settings.read'];

test('old consent and another selected organisation cause no report or token network access', async () => {
  const fetcher = () => { throw Error('Unexpected provider request'); };
  assert.equal((await readCashPosition(db(tenant, []), '2026-12-31', fetcher)).status, 'consent_required');
  assert.equal((await readCashPosition(db('other', scopes), '2026-12-31', fetcher)).status, 'connection_required');
  assert.equal((await readCashPosition(db(tenant, scopes), '2026-02-30', fetcher)).status, 'invalid_date');
  assert.equal((await readCashPosition(db(tenant, scopes), '9999-01-01', fetcher)).status, 'invalid_date');
});
test('only the three fixed read routes are requested; incomplete sources never produce partial totals', async () => {
  const urls: string[] = [];
  const fetcher = async (url: string, init: RequestInit) => {
    urls.push(url); assert.equal(init.method, 'GET'); assert.equal(init.redirect, 'error');
    assert.equal((init.headers as Record<string,string>)['Xero-tenant-id'], tenant);
    return new Response('{}', { status: 200 });
  };
  await assert.rejects(() => readCashPosition(db(tenant, scopes), '2026-12-31', fetcher), /Incomplete/);
  assert.deepEqual(urls.sort(), ['https://api.xero.com/api.xro/2.0/Accounts', 'https://api.xero.com/api.xro/2.0/Organisation', 'https://api.xero.com/api.xro/2.0/Reports/BalanceSheet?date=2026-12-31&periods=0&standardLayout=true&paymentsOnly=false'].sort());
});
