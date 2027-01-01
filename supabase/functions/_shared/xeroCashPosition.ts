import { buildCashPosition } from '../../../src/lib/cashPosition.ts';
import { activeToken, type database } from './server.ts';
import { SYNC_TENANT } from './xeroSyncModel.ts';

export async function readCashPosition(db: ReturnType<typeof database>, asOf: unknown, fetcher = fetch) {
  const today = new Date().toISOString().slice(0, 10);
  if (typeof asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) || new Date(asOf).toISOString().slice(0, 10) !== asOf || asOf > today) return { status: 'invalid_date', message: 'Choose a valid date on or before today.' };
  const { data: connection, error } = await db.from('xero_oauth_connection').select('selected_tenant_id,granted_scopes').eq('id', 'primary').maybeSingle();
  if (error || connection?.selected_tenant_id !== SYNC_TENANT) return { status: 'connection_required', message: 'Connect Xero and select SF Sauna in the connection settings below.' };
  const required = ['accounting.reports.balancesheet.read', 'accounting.settings.read'];
  if (!required.every(scope => connection.granted_scopes?.includes(scope))) return { status: 'consent_required', message: 'Reconnect Xero below to allow read-only balance sheet and account information. Existing payment syncing remains available.' };
  const { row, token } = await activeToken(db);
  if (row.selected_tenant_id !== SYNC_TENANT) throw Error('Organization changed.');
  const read = async (path: string) => {
    const response = await fetcher(`https://api.xero.com/api.xro/2.0/${path}`, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${token.access_token}`, 'Xero-tenant-id': SYNC_TENANT, Accept: 'application/json' } });
    if (!response.ok) throw Error('Accounting report unavailable.');
    const reader = response.body?.getReader();
    if (!reader) throw Error('Missing report response.');
    const chunks: Uint8Array[] = []; let size = 0;
    try { for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 2 * 1024 * 1024) { await reader.cancel(); throw Error('Report response too large.'); } chunks.push(part.value); } } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder().decode(bytes));
  };
  // Only these three fixed GET routes. No customer data or source records are stored.
  const [organisation, chart, report] = await Promise.all([
    read('Organisation'), read('Accounts'),
    read(`Reports/BalanceSheet?date=${asOf}&periods=0&standardLayout=true&paymentsOnly=false`),
  ]);
  if (organisation.Organisations?.length !== 1 || report.Reports?.length !== 1 || !Array.isArray(chart.Accounts)) throw Error('Incomplete accounting report.');
  const org = organisation.Organisations[0];
  if (org.OrganisationID !== SYNC_TENANT) throw Error('Organization mismatch.');
  return { status: 'ready', position: buildCashPosition({ report: report.Reports[0], accounts: chart.Accounts, asOf, fetchedAt: new Date().toISOString(), currency: org.BaseCurrency, organisation: org.Name }) };
}
