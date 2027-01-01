import { randomUUID } from 'node:crypto';
import type {
  BillingDelivery,
  ChargeRow,
  DepositRow,
  PaymentRow,
  ReceiptStatus,
  SettlementCommand,
  SettlementEntry,
  SettlementQuery,
  SettlementTotals,
  Statement,
} from '@retcon/contracts';
import { missing, requireBalance, scope } from './rules';

function add(a: string, b: string) {
  return String(BigInt(a) + BigInt(b));
}
function subtract(a: string, b: string) {
  const difference = BigInt(a) - BigInt(b);
  requireBalance(difference >= 0n);
  return String(difference);
}
function get<T>(rows: Map<string, T>, id: string) {
  const row = rows.get(id);
  if (!row) missing();
  return row;
}

export function delivery(d: BillingDelivery): SettlementEntry {
  requireBalance(d.category === 'PRODUCT' || d.category === 'PACKAGING');
  requireBalance(
    d.depositMinor === undefined ? !d.receipts.length : d.receipts.length === d.quantity,
  );
  return {
    id: randomUUID(),
    postedAt: new Date().toISOString(),
    operationId: d.operationId,
    action: 'DELIVERY',
    orderId: d.orderId,
    lineId: d.lineId,
    entryId: d.entryId,
    sourceAt: d.at,
    category: d.category,
    quantity: d.quantity,
    unitPriceMinor: d.unitPriceMinor,
    amountMinor: String(BigInt(d.quantity) * BigInt(d.unitPriceMinor)),
    rateMinor: d.depositMinor,
    receipts: d.receipts,
    allocations: [],
  };
}

// Only new postings depend on today's inspection. Historical payments keep their original effect.
export class Ledger {
  private readonly charges = new Map<string, ChargeRow>();
  private readonly payments = new Map<string, PaymentRow>();
  private readonly deposits = new Map<string, DepositRow>();
  private readonly compensation = new Map<string, string>();

  public constructor(
    private readonly entries: SettlementEntry[],
    private readonly states: Map<string, ReceiptStatus>,
  ) {
    for (const entry of entries) this.apply(entry, false);
  }

  public post(c: SettlementCommand): SettlementEntry {
    const entry: SettlementEntry = {
      id: randomUUID(),
      postedAt: new Date().toISOString(),
      operationId: c.operationId,
      action: c.action,
      purpose: c.purpose,
      reference: c.reference,
      reason: c.reason,
      paymentId: c.paymentId,
      targetId: c.targetId,
      amountMinor: c.amountMinor,
      allocations: c.allocations,
      receipts: [],
    };
    this.apply(entry, true);
    this.entries.push(entry);
    return entry;
  }

  private charge(entry: SettlementEntry) {
    this.charges.set(entry.id, {
      id: entry.id,
      category: entry.category!,
      amountMinor: entry.amountMinor!,
      adjustmentMinor: '0',
      paidMinor: '0',
      dueMinor: entry.amountMinor!,
    });
  }

  private pay(charge: ChargeRow, amount: string) {
    charge.dueMinor = subtract(charge.dueMinor, amount);
    charge.paidMinor = add(charge.paidMinor, amount);
  }

  private apply(entry: SettlementEntry, posting: boolean) {
    const target = entry.targetId!;
    const amount = entry.amountMinor!;
    switch (entry.action) {
      case 'DELIVERY':
        if (amount !== '0') this.charge(entry);
        for (const receipt of entry.receipts) {
          requireBalance(!this.deposits.has(receipt.receiptId));
          const status = get(this.states, receipt.receiptId);
          this.deposits.set(receipt.receiptId, {
            ...receipt,
            ...status,
            orderId: entry.orderId!,
            lineId: entry.lineId!,
            typeId: entry.entryId!,
            rateMinor: entry.rateMinor!,
            receivedMinor: '0',
            refundedMinor: '0',
            offsetMinor: '0',
            refundableMinor: '0',
            securedMinor: '0',
            heldMinor: '0',
            pendingMinor: '0',
            released: status.state === 'READY',
          });
        }
        break;
      case 'PAYMENT':
      case 'ALLOCATE': {
        if (entry.action === 'PAYMENT')
          this.payments.set(entry.id, {
            id: entry.id,
            reference: entry.reference!,
            purpose: entry.purpose!,
            amountMinor: amount,
            availableMinor: amount,
          });
        const payment = get(this.payments, entry.paymentId ?? entry.id);
        for (const { targetId, amountMinor } of entry.allocations) {
          payment.availableMinor = subtract(payment.availableMinor, amountMinor);
          if (payment.purpose === 'CHARGE') this.pay(get(this.charges, targetId), amountMinor);
          else {
            const deposit = get(this.deposits, targetId);
            if (posting) requireBalance(!deposit.released);
            deposit.receivedMinor = add(deposit.receivedMinor, amountMinor);
            requireBalance(BigInt(deposit.receivedMinor) <= BigInt(deposit.rateMinor));
          }
        }
        break;
      }
      case 'REFUND_ADVANCE': {
        const payment = get(this.payments, entry.paymentId!);
        payment.availableMinor = subtract(payment.availableMinor, amount);
        if (posting) entry.purpose = payment.purpose;
        break;
      }
      case 'REFUND':
        for (const { targetId, amountMinor } of entry.allocations) {
          const deposit = get(this.deposits, targetId);
          if (posting) requireBalance(deposit.released);
          deposit.refundedMinor = add(deposit.refundedMinor, amountMinor);
          this.remaining(deposit);
        }
        break;
      case 'COMPENSATION': {
        const deposit = get(this.deposits, target);
        if (posting) {
          requireBalance(
            !deposit.released && (deposit.state === 'DAMAGED' || deposit.state === 'LOST'),
          );
          entry.category = deposit.state === 'LOST' ? 'LOSS' : 'DAMAGE';
          entry.evidenceId = deposit.evidenceId;
        }
        requireBalance(!this.compensation.has(target));
        this.compensation.set(target, entry.id);
        this.charge(entry);
        break;
      }
      case 'ADJUST': {
        const charge = get(this.charges, target);
        charge.dueMinor = add(charge.dueMinor, amount);
        requireBalance(BigInt(charge.dueMinor) >= 0n);
        charge.adjustmentMinor = add(charge.adjustmentMinor, amount);
        break;
      }
      case 'OFFSET': {
        const deposit = get(this.deposits, target);
        const chargeId = get(this.compensation, target);
        if (posting) {
          requireBalance(
            !deposit.released && (deposit.state === 'DAMAGED' || deposit.state === 'LOST'),
          );
          entry.evidenceId = chargeId;
        }
        this.pay(get(this.charges, chargeId), amount);
        deposit.offsetMinor = add(deposit.offsetMinor, amount);
        this.remaining(deposit);
        break;
      }
      case 'RELEASE': {
        const deposit = get(this.deposits, target);
        if (posting) {
          requireBalance(!deposit.released && deposit.state === 'DAMAGED');
          entry.evidenceId = deposit.evidenceId;
        }
        deposit.released = true;
        break;
      }
    }
  }

  private remaining(d: DepositRow) {
    return subtract(subtract(d.receivedMinor, d.refundedMinor), d.offsetMinor);
  }

  private totals(): SettlementTotals {
    const t: SettlementTotals = {
      productDebtMinor: '0',
      packagingDebtMinor: '0',
      compensationDebtMinor: '0',
      chargeAdvanceMinor: '0',
      depositAdvanceMinor: '0',
      depositPendingMinor: '0',
      depositReceivedMinor: '0',
      depositBalanceMinor: '0',
      depositSecuredMinor: '0',
      depositHeldMinor: '0',
      depositRefundableMinor: '0',
      depositRefundedMinor: '0',
      depositOffsetMinor: '0',
      outstanding: 0,
      returned: 0,
    };
    for (const c of this.charges.values()) {
      const key =
        c.category === 'PRODUCT'
          ? 'productDebtMinor'
          : c.category === 'PACKAGING'
            ? 'packagingDebtMinor'
            : 'compensationDebtMinor';
      t[key] = add(t[key], c.dueMinor);
    }
    for (const p of this.payments.values()) {
      const key = p.purpose === 'CHARGE' ? 'chargeAdvanceMinor' : 'depositAdvanceMinor';
      t[key] = add(t[key], p.availableMinor);
    }
    for (const d of this.deposits.values()) {
      if (d.state === 'OUTSTANDING' || d.state === 'LOST') t.outstanding++;
      else t.returned++;
      const balance = this.remaining(d);
      t.depositBalanceMinor = add(t.depositBalanceMinor, balance);
      if (d.released) d.refundableMinor = balance;
      else {
        d.pendingMinor = subtract(d.rateMinor, d.receivedMinor);
        if (d.state === 'OUTSTANDING') d.securedMinor = balance;
        else d.heldMinor = balance;
      }
      t.depositPendingMinor = add(t.depositPendingMinor, d.pendingMinor);
      t.depositReceivedMinor = add(t.depositReceivedMinor, d.receivedMinor);
      t.depositSecuredMinor = add(t.depositSecuredMinor, d.securedMinor);
      t.depositHeldMinor = add(t.depositHeldMinor, d.heldMinor);
      t.depositRefundableMinor = add(t.depositRefundableMinor, d.refundableMinor);
      t.depositRefundedMinor = add(t.depositRefundedMinor, d.refundedMinor);
      t.depositOffsetMinor = add(t.depositOffsetMinor, d.offsetMinor);
    }
    return t;
  }

  public statement(q: SettlementQuery, linkState: Statement['linkState']): Statement {
    const { view, page, limit } = q;
    const result: Statement = {
      ...scope(q),
      linkState,
      currency: 'KZT',
      totals: this.totals(),
      view,
      page,
      limit,
      total: 0,
      entries: [],
      charges: [],
      payments: [],
      deposits: [],
    };
    function slice<T>(rows: T[]) {
      result.total = rows.length;
      return rows.slice((page - 1) * limit, page * limit);
    }
    switch (view) {
      case 'ENTRIES':
        result.entries = slice([...this.entries].reverse());
        break;
      case 'CHARGES':
        result.charges = slice([...this.charges.values()]);
        break;
      case 'PAYMENTS':
        result.payments = slice([...this.payments.values()]);
        break;
      case 'DEPOSITS':
        result.deposits = slice([...this.deposits.values()]);
        break;
    }
    return result;
  }
}
