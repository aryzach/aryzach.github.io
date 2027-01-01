import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCashPosition, balanceMonthEndOnOrBefore } from '../src/lib/cashPosition.ts';
import { validateTokenSet } from '../supabase/functions/_shared/xero.ts';

const leaf = (id: string, value: string) => ({ RowType: 'Row', Cells: [{ Value: id, Attributes: [{ Id: 'account', Value: id }] }, { Value: value }] });
const total = (value: string) => ({ RowType: 'SummaryRow', Cells: [{ Value: 'Total Liabilities' }, { Value: value }] });
function fixture() {
  return { asOf: '2026-12-31', fetchedAt: '2027-01-01T01:00:00Z', currency: 'USD', organisation: 'Synthetic business',
    accounts: [
      { AccountID: 'bank', Name: 'Checking', Type: 'BANK', BankAccountType: 'BANK' },
      { AccountID: 'card', Name: 'Card', Type: 'BANK', BankAccountType: 'CREDITCARD' },
      { AccountID: 'deposit', Code: '200', Name: 'Security Deposits', Type: 'CURRLIAB', Class: 'LIABILITY' },
      { AccountID: 'prepaid', Name: 'Unearned rent', Type: 'CURRLIAB' },
      { AccountID: 'tax', Name: 'Sales tax', Type: 'CURRLIAB' },
      { AccountID: 'equity', Name: 'Equity', Type: 'EQUITY' },
    ], report: { ReportType: 'BalanceSheet', Rows: [
      { RowType: 'Section', Title: 'Assets', Rows: [] },
      { RowType: 'Section', Title: 'Bank', Rows: [leaf('bank', '10000.00'), leaf('card', '-1200.00')] },
      { RowType: 'Section', Title: 'Liabilities', Rows: [] },
      { RowType: 'Section', Title: 'Current Liabilities', Rows: [leaf('deposit', '2000.00'), leaf('prepaid', '500.00'), leaf('tax', '300.00'), total('2800.00')] },
      { RowType: 'Section', Title: '', Rows: [{ RowType: 'Row', Cells: [{ Value: 'Net Assets' }, { Value: '6000.00' }] }] },
      { RowType: 'Section', Title: 'Equity', Rows: [leaf('equity', '6000.00')] },
      { RowType: 'Header', Cells: [{ Value: '' }, { Value: '31 Dec 2026' }] },
    ] },
  };
}
test('flat Xero layout separates cards from cash and includes prepaid rent and tax exactly once', () => {
  const p = buildCashPosition(fixture());
  assert.equal(p.cash, 1000000); assert.equal(p.creditCards, 120000); assert.equal(p.securityDeposits, 200000);
  assert.equal(p.otherLiabilities, 80000); assert.equal(p.totalLiabilities, 400000); assert.equal(p.cashAfterLiabilities, 600000);
  assert.equal(p.accounts.length, 5);
});
test('a card moved by Xero to liabilities does not change the cushion', () => {
  const f = fixture(); f.report.Rows[1].Rows.pop(); f.report.Rows[3].Rows.unshift(leaf('card', '1200.00')); f.report.Rows[3].Rows[4] = total('4000.00');
  const p = buildCashPosition(f); assert.equal(p.cashAfterLiabilities, 600000); assert.equal(p.creditCards, 120000);
});
test('bank overdrafts are deducted from cash and never deducted twice', () => {
  const f = fixture(); f.report.Rows[1].Rows = [leaf('card', '-1200.00')]; f.report.Rows[3].Rows.unshift(leaf('bank', '500.00')); f.report.Rows[3].Rows[4] = total('3300.00');
  const p = buildCashPosition(f); assert.equal(p.cash, -50000); assert.equal(p.totalLiabilities, 400000); assert.equal(p.cashAfterLiabilities, -450000);
});
test('a complete zero deposit balance is zero, but missing or unreconciled sources never become zero', () => {
  const f = fixture(); f.report.Rows[3].Rows = [leaf('prepaid', '500.00'), leaf('tax', '300.00'), total('800.00')];
  assert.equal(buildCashPosition(f).securityDeposits, 0);
  f.report.Rows[3].Rows[2] = total('801.00'); assert.throws(() => buildCashPosition(f), /reconcile/);
  assert.throws(() => buildCashPosition({ ...fixture(), accounts: [] }), /complete/);
  const missing = fixture(); missing.accounts = missing.accounts.filter(a => a.AccountID !== 'deposit'); assert.throws(() => buildCashPosition(missing), /missing/);
});
test('rejects duplicate, blank, inconsistent columns and unmatched nonzero report rows', () => {
  for (const mutate of [
    (f: ReturnType<typeof fixture>) => f.report.Rows[1].Rows.push(leaf('bank', '10000.00')),
    (f: ReturnType<typeof fixture>) => { f.report.Rows[1].Rows[0].Cells[1].Value = ''; },
    (f: ReturnType<typeof fixture>) => { f.report.Rows[1].Rows[0].Cells.push({ Value: '10000.00' }); },
    (f: ReturnType<typeof fixture>) => f.report.Rows[3].Rows.unshift(leaf('unknown', '20.00')),
  ]) { const f = fixture(); mutate(f); assert.throws(() => buildCashPosition(f)); }
});
test('new read-only consent does not break refresh of existing payment-only connections', () => {
  const token = { access_token: 'synthetic', refresh_token: 'synthetic', expires_in: 1800, scope: 'offline_access accounting.contacts.read accounting.invoices.read accounting.payments.read accounting.banktransactions.read' };
  assert.equal(validateTokenSet(token), token);
  assert.equal(validateTokenSet({ ...token, scope: token.scope + ' accounting.settings.read accounting.reports.balancesheet.read' }).expires_in, 1800);
  assert.throws(() => validateTokenSet({ ...token, scope: token.scope + ' accounting.reports.read' }));
});

test('Xero comparison columns are ignored after matching the requested date', () => {
  const f = fixture();
  const addComparison = (rows: { Cells?: { Value: string }[]; RowType?: string; Rows?: unknown[] }[]) => { for (const row of rows) { if (row.Cells) row.Cells.push({ Value: row.RowType === 'Header' ? '31 Dec 2025' : '987654.32' }); if (row.Rows) addComparison(row.Rows as typeof rows); } };
  addComparison(f.report.Rows);
  const p = buildCashPosition(f);
  assert.equal(p.cash, 1000000); assert.equal(p.cashAfterLiabilities, 600000);
  f.report.Rows.at(-1)!.Cells![1].Value = '30 Dec 2026';
  assert.throws(() => buildCashPosition(f), /date does not match/);
});

test('month-end dates never move a requested position into the future', () => {
  assert.equal(balanceMonthEndOnOrBefore('2027-01-01'), '2026-12-31');
  assert.equal(balanceMonthEndOnOrBefore('2027-01-31'), '2027-01-31');
  assert.equal(balanceMonthEndOnOrBefore('2028-03-01'), '2028-02-29');
  assert.equal(balanceMonthEndOnOrBefore('2027-03-01'), '2027-02-28');
  assert.throws(() => balanceMonthEndOnOrBefore('2027-02-30'));
});
