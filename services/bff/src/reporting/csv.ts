import { StreamableFile } from '@nestjs/common';
import type { AccountReport, ContainerReport } from '@retcon/contracts';

type Cell = string | number | undefined;
function file(name: string, rows: Cell[][]) {
  const text = rows
    .map((row) =>
      row.map((value) => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(','),
    )
    .join('\r\n');
  return new StreamableFile(Buffer.from('\uFEFF' + text + '\r\n'), {
    type: 'text/csv; charset=utf-8',
    disposition: 'attachment; filename="' + name + '.csv"',
  });
}

// Only fixed labels, UUIDs, validated timestamps and numeric measures enter the export.
export function stockCsv(report: ContainerReport) {
  const { linkId, siteId, from, to, asOf, items } = report;
  const fields = [
    'typeId',
    'returnPolicy',
    'opening',
    'received',
    'handedOver',
    'returned',
    'closing',
    'returning',
    'disputed',
    'lost',
    'over30Days',
    'cycles',
    'meanCycleHours',
  ] as const;
  return file('containers', [
    ['linkId', 'siteId', 'from', 'to', 'asOf', ...fields],
    ...items.map((row) => [linkId, siteId, from, to, asOf, ...fields.map((k) => row[k])]),
  ]);
}
export function moneyCsv(report: AccountReport) {
  const { linkId, siteId, contractVersion, from, to, asOf, currency } = report;
  const scope = [linkId, siteId, contractVersion, from, to, asOf, currency];
  const rows: Cell[][] = [
    [
      'linkId',
      'siteId',
      'contractVersion',
      'from',
      'to',
      'asOf',
      'currency',
      'section',
      'measure',
      'valueMinor',
      'count',
    ],
  ];
  for (const section of ['opening', 'change', 'closing'] as const) {
    for (const [key, value] of Object.entries(report[section]))
      rows.push([...scope, section, key, value, undefined]);
  }
  for (const row of report.activity) {
    const key = [row.action, row.purpose].filter(Boolean).join('_');
    rows.push(
      [...scope, 'posted', key, row.amountMinor, row.count],
      [...scope, 'allocated', key, row.allocatedMinor, row.count],
    );
  }
  for (const band of report.aging)
    rows.push([...scope, 'ageMinDays', band.minDays, band.amountMinor, band.count]);
  rows.push([...scope, 'timing', 'latePostings', undefined, report.latePostings]);
  return file('statement', rows);
}
