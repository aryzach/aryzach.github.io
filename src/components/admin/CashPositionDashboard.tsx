import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { previewEnabled, services } from '@/lib/runtime';
import { balanceMonthEndOnOrBefore, type CashPosition, type CashPositionGroup } from '@/lib/cashPosition';

type Result = { status: 'ready'; position: CashPosition } | { status: string; message?: string };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const labels: Record<CashPositionGroup, string> = { cash: 'Cash accounts', security_deposits: 'Security deposit liabilities', credit_cards: 'Credit card liabilities', other_liabilities: 'Other liabilities' };

export function CashPositionDashboard({ password }: { password: string }) {
  const [date, setDate] = useState(() => balanceMonthEndOnOrBefore(today())), [revision, setRevision] = useState(0);
  const [position, setPosition] = useState<CashPosition | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const read = useCallback(async (asOf: string, signal: AbortSignal) => {
    const response = await fetch(`${services.supabaseUrl}/functions/v1/xero-admin`, { method: 'POST', cache: 'no-store', signal, headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'x-admin-password': password }, body: JSON.stringify({ action: 'cash_position', asOf }) });
    if (!response.ok) throw Error(response.status === 401 ? 'Admin authorization required. Sign in again.' : 'Could not load the complete Xero balance sheet. Retry or check the Xero connection below.');
    return await response.json() as Result;
  }, [password]);
  useEffect(() => {
    const controller = new AbortController(); setPosition(null); setMessage('');
    if (previewEnabled) { setMessage('Live balances are unavailable in local preview. No financial records have been loaded.'); return; }
    setBusy(true);
    void read(date, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.status === 'ready' && 'position' in result) setPosition(result.position);
      else setMessage(('message' in result && result.message) || 'The balance sheet is not available. Check the Xero connection below.');
    }).catch(error => { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Could not load balances.'); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [date, revision, read]);
  const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: position?.currency || 'USD' }).format(value / 100);
  return <section aria-label="Cash and liabilities" className="space-y-5 py-3">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><h3 className="text-xl font-semibold">Cash & liabilities</h3><p className="mt-1 max-w-2xl text-sm text-muted-foreground">See how much cash remains after setting aside your recorded obligations. Xero supplies month-end snapshots; the latest completed month is selected by default.</p></div>
      <div className="flex flex-wrap items-end gap-3"><label className="text-sm">Balance month<input aria-label="Balance month" type="month" max={balanceMonthEndOnOrBefore(today()).slice(0, 7)} value={date.slice(0, 7)} onChange={e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { const [year, month] = e.target.value.split('-').map(Number); setDate(new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)); } }} className="mt-1 block rounded-md border bg-background px-3 py-2" /></label><Button variant="outline" disabled={busy || previewEnabled} onClick={() => setRevision(r => r + 1)}>{busy ? 'Loading…' : 'Refresh balances'}</Button></div>
    </div>
    {busy && <p role="status">Reading the Xero balance sheet…</p>}
    {message && <p role="status" className="rounded-lg border bg-muted/40 p-4 text-sm">{message}</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
      ['Total cash', position?.cash], ['Security deposit liabilities', position?.securityDeposits], ['Credit card liabilities', position?.creditCards], ['Other liabilities', position?.otherLiabilities],
    ].map(([label, value]) => <div className="rounded-xl border bg-card p-5" key={String(label)}><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{typeof value === 'number' ? money(value) : '—'}</p></div>)}</div>
    <div className="rounded-xl border bg-primary/5 p-5"><p className="font-medium">Cash after recorded liabilities</p><p className="mt-2 text-3xl font-semibold tabular-nums">{position ? money(position.cashAfterLiabilities) : '—'}</p><p className="mt-2 text-sm text-muted-foreground">Total cash − security deposits − credit card balances − other liabilities{position ? ` (${money(position.totalLiabilities)} total liabilities)` : ''}.</p></div>
    <p className="max-w-4xl text-sm text-muted-foreground">This is a business cash cushion based on Xero’s books, not personal savings or profit. It includes recorded prepaid rent, reservation deposits, taxes, unpaid bills and loans under other liabilities. Future operating costs and obligations not entered in Xero are excluded. Bank-feed delays and unreconciled transactions can affect the balances. Credit cards are excluded from cash and deducted once as liabilities.</p>
    {position && <>
      <p className="text-xs text-muted-foreground">{position.organisation} · {position.currency} · Accrual month-end balance sheet as of {position.asOf} · Retrieved {new Date(position.fetchedAt).toLocaleString()}</p>
      {position.issues.map(issue => <p role="status" key={issue} className="text-sm text-amber-800">{issue}</p>)}
      <div className="grid gap-4 lg:grid-cols-2">{(Object.entries(labels) as [CashPositionGroup, string][]).map(([group, label]) => <div className="min-w-0 rounded-xl border p-4" key={group}><h4 className="font-semibold">{label}</h4><div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><th className="py-2 text-left">Account</th><th className="py-2 text-right">Balance</th></tr></thead><tbody>{position.accounts.filter(a => a.group === group).map(a => <tr className="border-b last:border-0" key={a.id}><td className="py-3 pr-3">{a.name}{a.code && <span className="ml-2 text-xs text-muted-foreground">{a.code}</span>}</td><td className="whitespace-nowrap py-3 text-right tabular-nums">{money(a.cents)}</td></tr>)}</tbody></table>{!position.accounts.some(a => a.group === group) && <p className="py-3 text-sm text-muted-foreground">No nonzero balances reported in this category.</p>}</div></div>)}</div>
    </>}
  </section>;
}
