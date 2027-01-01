import type {
  AccountPeriod,
  AccountBalance,
  AccountReport,
  SettlementEntry,
  ReportJournal,
  PostingSummary,
  PaymentPurpose,
} from '@retcon/contracts';
import { consistent } from './rules';

const keys = [
  'productDebtMinor',
  'packagingDebtMinor',
  'compensationDebtMinor',
  'chargeAdvanceMinor',
  'depositAdvanceMinor',
  'depositBalanceMinor',
] as const;
type Debt = 'productDebtMinor' | 'packagingDebtMinor' | 'compensationDebtMinor';
interface Charge {
  field: Debt;
  at: string;
  due: bigint;
}
function empty(): AccountBalance {
  return {
    productDebtMinor: '0',
    packagingDebtMinor: '0',
    compensationDebtMinor: '0',
    chargeAdvanceMinor: '0',
    depositAdvanceMinor: '0',
    depositBalanceMinor: '0',
  };
}
function sum(e: SettlementEntry) {
  return e.allocations.reduce((s, a) => s + BigInt(a.amountMinor), 0n);
}

// Use posting dates throughout. Current inspection status cannot establish a historical release date.
export function statement(q: AccountPeriod, journal: ReportJournal): AccountReport {
  const balance = empty();
  const charges = new Map<string, Charge>();
  const payments = new Map<string, PaymentPurpose>();
  const compensations = new Map<string, string>();
  const activity = new Map<string, PostingSummary>();
  const add = (key: keyof AccountBalance, amount: bigint) => {
    const next = BigInt(balance[key]) + amount;
    consistent(next >= 0n);
    balance[key] = String(next);
  };
  const changeCharge = (id: string, amount: bigint) => {
    const c = charges.get(id);
    consistent(c && c.due + amount >= 0n);
    c.due += amount;
    add(c.field, amount);
  };
  const age = () => {
    const bands = [0, 30, 60, 90].map((minDays) => ({ minDays, count: 0, amountMinor: '0' }));
    for (const c of charges.values()) {
      if (!c.due) continue;
      const days = Math.floor((Date.parse(q.to) - Date.parse(c.at)) / 86400000);
      const band = bands[Math.min(3, Math.floor(days / 30))]!;
      band.count++;
      band.amountMinor = String(BigInt(band.amountMinor) + c.due);
    }
    return bands;
  };
  let opening: AccountBalance | undefined;
  let closing: AccountBalance | undefined;
  let aging: ReturnType<typeof age> | undefined;
  let latePostings = 0;
  let last = '';
  for (const e of journal.entries) {
    consistent(e.postedAt >= last);
    last = e.postedAt;
    if (!opening && e.postedAt >= q.from) opening = { ...balance };
    if (!closing && e.postedAt >= q.to) {
      closing = { ...balance };
      aging = age();
    }
    if (e.sourceAt && e.sourceAt >= q.from && e.sourceAt < q.to && e.postedAt >= q.to)
      latePostings++;
    const amount = BigInt(e.amountMinor ?? '0');
    let purpose = e.purpose;
    switch (e.action) {
      case 'DELIVERY':
      case 'COMPENSATION': {
        const field =
          e.category === 'PRODUCT'
            ? 'productDebtMinor'
            : e.category === 'PACKAGING'
              ? 'packagingDebtMinor'
              : 'compensationDebtMinor';
        charges.set(e.id, { at: e.postedAt, field, due: 0n });
        changeCharge(e.id, amount);
        if (e.action === 'COMPENSATION') compensations.set(e.targetId!, e.id);
        break;
      }
      case 'ADJUST':
        changeCharge(e.targetId!, amount);
        break;
      case 'PAYMENT':
      case 'ALLOCATE': {
        if (e.action === 'PAYMENT') {
          consistent(purpose);
          payments.set(e.id, purpose);
        } else purpose = payments.get(e.paymentId!);
        consistent(purpose);
        const allocated = sum(e);
        add(
          purpose === 'CHARGE' ? 'chargeAdvanceMinor' : 'depositAdvanceMinor',
          (e.action === 'PAYMENT' ? amount : 0n) - allocated,
        );
        if (purpose === 'DEPOSIT') add('depositBalanceMinor', allocated);
        else for (const a of e.allocations) changeCharge(a.targetId, -BigInt(a.amountMinor));
        break;
      }
      case 'OFFSET':
        changeCharge(compensations.get(e.targetId!)!, -amount);
        add('depositBalanceMinor', -amount);
        break;
      case 'REFUND_ADVANCE': {
        const original = payments.get(e.paymentId!);
        consistent(original && original === purpose);
        add(original === 'CHARGE' ? 'chargeAdvanceMinor' : 'depositAdvanceMinor', -amount);
        break;
      }
      case 'REFUND':
        add('depositBalanceMinor', -sum(e));
        break;
      case 'RELEASE':
        break;
      default:
        consistent(false);
    }
    if (e.postedAt >= q.from && e.postedAt < q.to) {
      const key = e.action + ':' + (purpose ?? '');
      const row = activity.get(key) ?? {
        action: e.action,
        purpose,
        count: 0,
        amountMinor: '0',
        allocatedMinor: '0',
      };
      row.count++;
      row.amountMinor = String(BigInt(row.amountMinor) + amount);
      row.allocatedMinor = String(BigInt(row.allocatedMinor) + sum(e));
      activity.set(key, row);
    }
  }
  opening ??= { ...balance };
  closing ??= { ...balance };
  const change = empty();
  for (const key of keys) {
    consistent(journal.totals[key] === balance[key]);
    change[key] = String(BigInt(closing[key]) - BigInt(opening[key]));
  }
  return {
    ...q,
    asOf: journal.asOf,
    currency: 'KZT',
    opening,
    closing,
    change,
    aging: aging ?? age(),
    activity: [...activity.values()],
    latePostings,
  };
}
