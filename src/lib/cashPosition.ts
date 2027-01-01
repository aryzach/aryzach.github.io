/** A point-in-time ledger view in the organisation's base currency, all amounts in cents. */
export type CashPositionGroup = 'cash' | 'security_deposits' | 'credit_cards' | 'other_liabilities';
export interface CashPositionAccount { id: string; name: string; code: string; group: CashPositionGroup; cents: number }
export interface CashPosition {
  asOf: string; fetchedAt: string; currency: string; organisation: string;
  accounts: CashPositionAccount[];
  cash: number; securityDeposits: number; creditCards: number; otherLiabilities: number;
  totalLiabilities: number; cashAfterLiabilities: number;
  issues: string[];
}
/** Xero's BalanceSheet API resolves to month end; avoid future incomplete months. */
export function balanceMonthEndOnOrBefore(value: string) {
  const day = new Date(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw Error('Invalid balance date.');
  const end = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  return value === end ? value : new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 0)).toISOString().slice(0, 10);
}

type XeroAccount = { AccountID: string; Name: string; Code?: string; Type?: string; Class?: string; BankAccountType?: string };
type Cell = { Value?: string; Attributes?: { Id?: string; Value?: string }[] };
type Row = { RowType?: string; Title?: string; Cells?: Cell[]; Rows?: Row[] };
type Report = { ReportID?: string; ReportType?: string; Rows?: Row[] };

const cents = (value: string | undefined) => {
  // Xero JSON reports use signed, unformatted decimal strings. Do not treat blanks as zero.
  if (typeof value !== 'string' || !/^-?\d+(?:\.\d{1,2})?$/.test(value)) throw Error('A balance is missing or has an unsupported format.');
  const result = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(result)) throw Error('A balance is outside the supported range.');
  return result;
};

/** Standard-layout balance sheet only. Never sum subtotals alongside account rows. */
export function buildCashPosition(input: { report: Report; accounts: XeroAccount[]; asOf: string; fetchedAt: string; currency: string; organisation: string }): CashPosition {
  if ((input.report.ReportType || input.report.ReportID) !== 'BalanceSheet' || !Array.isArray(input.report.Rows) || !input.accounts.length || !/^[A-Z]{3}$/.test(input.currency)) throw Error('The complete balance sheet and chart of accounts are required.');
  // Xero may include a prior-period comparison by default. Read only the
  // requested-date column after matching its header, never add comparison balances.
  const header = input.report.Rows.find(row => row.RowType === 'Header');
  const dateValue = header?.Cells?.[1]?.Value?.trim() || '';
  const match = /^(\d{1,2}) ([A-Za-z]{3,9}) (\d{4})$/.exec(dateValue);
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const month = match ? months.indexOf(match[2].slice(0, 3).toLowerCase()) + 1 : 0;
  const headerDate = /^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? dateValue : match && month
    ? `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}` : null;
  if (headerDate !== input.asOf || !header?.Cells || header.Cells.length < 2) throw Error('The balance sheet date does not match the requested date.');
  const columnCount = header.Cells.length;
  const accountMap = new Map(input.accounts.map(a => [a.AccountID, a]));
  if (accountMap.size !== input.accounts.length) throw Error('Repeated chart of accounts identifier.');
  const accounts: CashPositionAccount[] = [], seen = new Set<string>(), issues: string[] = [];
  let liabilityTotal: number | null = null, reportedLiabilityLeaves = 0, hasAssets = false, hasLiabilities = false;
  const walk = (rows: Row[], side: 'assets' | 'liabilities' | null) => {
    for (const row of rows) {
      const title = (row.Title || '').trim().toLowerCase();
      if (title === 'assets') side = 'assets';
      if (title === 'liabilities') side = 'liabilities';
      if (title === 'equity' || title === 'net assets') side = null;
      const next = side;
      if (title === 'assets') hasAssets = true;
      if (title === 'liabilities') hasLiabilities = true;
      if (row.RowType === 'SummaryRow' && row.Cells?.[0]?.Value?.trim().toLowerCase() === 'total liabilities') liabilityTotal = cents(row.Cells[1]?.Value);
      if (row.Rows) walk(row.Rows, next);
      // Net Assets is a calculated Row in Xero, not an account or an obligation.
      if (row.RowType === 'Row' && row.Cells?.[0]?.Value?.trim().toLowerCase() === 'net assets') { side = null; continue; }
      if (row.RowType !== 'Row' || !row.Cells?.length || !next) continue;
      if (row.Cells.length !== columnCount) throw Error('The balance sheet columns are inconsistent.');
      const value = cents(row.Cells[1]?.Value);
      const ids = [...new Set(row.Cells.flatMap(c => (c.Attributes || []).filter(a => a.Id?.toLowerCase() === 'account').map(a => a.Value).filter(Boolean)))];
      if (ids.length !== 1) { if (value !== 0) throw Error('A balance sheet row cannot be matched to one account.'); continue; }
      const id = ids[0]!;
      if (seen.has(id)) throw Error('A balance sheet account appears more than once.');
      seen.add(id);
      const a = accountMap.get(id);
      if (!a) throw Error('A balance sheet account is missing from the chart of accounts.');
      if (next === 'liabilities') reportedLiabilityLeaves += value;
      const bank = a.Type === 'BANK';
      const card = bank && a.BankAccountType === 'CREDITCARD';
      // Credit cards can be negative bank assets or positive liabilities in Xero.
      const liability = next === 'liabilities' || a.Class === 'LIABILITY' || ['CURRLIAB', 'LIABILITY', 'TERMLIAB'].includes(a.Type || '');
      let group: CashPositionGroup;
      let amount = value;
      if (card) { group = 'credit_cards'; amount = next === 'assets' ? -value : value; }
      else if (bank) { group = 'cash'; amount = next === 'liabilities' ? -value : value; }
      else if (liability) {
        amount = next === 'assets' ? -value : value;
        group = a.Code === '200' && a.Name.trim().toLowerCase() === 'security deposits' ? 'security_deposits' : 'other_liabilities';
      } else continue;
      accounts.push({ id, code: a.Code || '', name: a.Name, group, cents: amount });
    }
  };
  walk(input.report.Rows, null);
  if (!hasAssets || !hasLiabilities || liabilityTotal === null || liabilityTotal !== reportedLiabilityLeaves) throw Error('The balance sheet detail does not reconcile to total liabilities.');
  if (!input.accounts.some(a => a.Code === '200' && a.Name.trim().toLowerCase() === 'security deposits' && (a.Class === 'LIABILITY' || ['CURRLIAB', 'LIABILITY', 'TERMLIAB'].includes(a.Type || '')))) throw Error('The security deposit liability account needs review.');
  if (!accounts.some(a => a.group === 'cash')) throw Error('No cash accounts were returned; cash is unknown.');
  if (accounts.some(a => a.group !== 'cash' && a.cents < 0)) issues.push('Some liability accounts have debit balances. Review the signed account amounts below.');
  const sum = (g: CashPositionGroup) => accounts.filter(a => a.group === g).reduce((s, a) => s + a.cents, 0);
  const cash = sum('cash'), securityDeposits = sum('security_deposits'), creditCards = sum('credit_cards'), otherLiabilities = sum('other_liabilities');
  const totalLiabilities = securityDeposits + creditCards + otherLiabilities;
  if (![cash, totalLiabilities, cash - totalLiabilities].every(Number.isSafeInteger)) throw Error('Balance totals exceed the supported range.');
  return { asOf: input.asOf, fetchedAt: input.fetchedAt, currency: input.currency, organisation: input.organisation, accounts, cash, securityDeposits, creditCards, otherLiabilities, totalLiabilities, cashAfterLiabilities: cash - totalLiabilities, issues };
}
