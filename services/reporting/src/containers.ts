import type { ContainerReport, ContainerRow, StockFacts, ReportPeriod } from '@retcon/contracts';
import { consistent } from './rules';

export function containers(q: ReportPeriod, facts: StockFacts): ContainerReport {
  const groups = new Map<string, ContainerRow>();
  const elapsed = new Map<string, number>();
  const open = new Map<
    string,
    { at: number; row: ContainerRow; disputed: boolean; lost: boolean; returning: boolean }
  >();
  let movementCount = 0;
  for (const m of facts.items) {
    if (m.at >= q.to) continue;
    const during = m.at >= q.from;
    if (during) movementCount++;
    const group = m.typeId + ':' + m.returnPolicy;
    let row = groups.get(group);
    if (!row) {
      row = {
        typeId: m.typeId,
        returnPolicy: m.returnPolicy,
        opening: 0,
        closing: 0,
        received: 0,
        returned: 0,
        handedOver: 0,
        disputed: 0,
        lost: 0,
        returning: 0,
        over30Days: 0,
        cycles: 0,
      };
      groups.set(group, row);
    }
    if (m.action === 'RECEIVE') {
      if (during) row.received += m.quantity;
      if (m.returnPolicy === 'RETURNABLE') {
        consistent(!open.has(m.itemId));
        if (!during) row.opening++;
        open.set(m.itemId, {
          at: Date.parse(m.at),
          row,
          disputed: false,
          lost: false,
          returning: false,
        });
      }
    }
    const cycle = open.get(m.itemId);
    consistent(Boolean(m.outstanding) === (Boolean(cycle) && m.action !== 'ACCEPT_RETURN'));
    if (m.action === 'ACCEPT_RETURN') {
      consistent(cycle && cycle.row === row);
      if (during) {
        row.returned++;
        row.cycles++;
        const duration = Date.parse(m.at) - cycle.at;
        consistent(duration >= 0);
        elapsed.set(group, (elapsed.get(group) ?? 0) + duration);
      } else row.opening--;
      open.delete(m.itemId);
    } else if (cycle) {
      if (during && (m.action === 'HAND_OVER' || m.action === 'RECORD_PICKUP')) row.handedOver++;
      cycle.returning = m.holder === 'RETURNING';
      cycle.disputed = m.disputed;
      cycle.lost = m.lifecycle === 'LOST';
    }
  }
  for (const cycle of open.values()) {
    const row = cycle.row;
    row.closing++;
    if (cycle.disputed) row.disputed++;
    if (cycle.returning) row.returning++;
    if (cycle.lost) row.lost++;
    if (Date.parse(q.to) - cycle.at > 30 * 86400000) row.over30Days++;
  }
  for (const [key, row] of groups) {
    if (row.cycles)
      row.meanCycleHours = Number((elapsed.get(key)! / row.cycles / 3600000).toFixed(2));
    if (row.returnPolicy === 'RETURNABLE')
      consistent(row.opening + row.received - row.returned === row.closing);
  }
  return {
    ...q,
    asOf: facts.asOf,
    movementCount,
    items: [...groups.values()].filter((r) => r.opening || r.received || r.returned || r.closing),
  };
}
