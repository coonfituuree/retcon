import type { HandoverDocument } from '@retcon/contracts';

function escape(value: string | number) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
function row(label: string, value: string | number) {
  return '<tr><th>' + escape(label) + '</th><td>' + escape(value) + '</td></tr>';
}
export function printHandover(doc: HandoverDocument) {
  const b = doc.basis;
  const title = b.direction === 'DELIVERY' ? 'Акт передачи' : 'Акт возврата';
  const organization = (id: string) => (id === b.sellerId ? b.sellerName : b.supplierName);
  const money = (n: number) => (n / 100).toFixed(2) + ' ' + b.currency;
  const actions = {
    ISSUE: 'Оформление',
    CORRECT: 'Исправление',
    DISPUTE: 'Разногласие',
    ACCEPT: 'Согласование',
  };
  const state =
    doc.state === 'PENDING'
      ? 'На согласовании'
      : doc.state === 'DISPUTED'
        ? 'Оспорен'
        : 'Согласован';
  const data = [
    row('Документ', doc.documentId + ' · v' + doc.version + ' · ' + state),
    row('Поставщик', b.supplierName),
    row('Продавец', b.sellerName),
    row('Точка', b.siteName + ' · ' + b.address),
    row('Заказ', b.orderId + ' · v' + b.fulfillmentVersion),
    row('Приёмка', b.operationId + ' · ' + b.acceptedAt + ' · ' + organization(b.acceptedBy)),
    row('Позиция', b.name + ' · ' + b.code),
    row('Принято по учёту', b.quantity + ' ' + (b.unit ?? 'шт.')),
    row('Заявлено в акте', doc.revisions.at(-1)?.declaredQuantity ?? b.quantity),
    row('Цена за единицу', money(b.unitPriceMinor)),
    b.returnPolicy
      ? row('Тара', b.returnPolicy === 'RETURNABLE' ? 'Возвратная' : 'Невозвратная')
      : '',
    b.depositMinor !== undefined ? row('Залог за единицу', money(b.depositMinor)) : '',
    row('Условия договора · v' + b.contractVersion, b.terms),
    ...b.receipts.map((r) =>
      row(
        'Тара · ' + r.itemId,
        r.operationId + ' · ' + r.quantity + ' шт.' + (r.dueAt ? ' · вернуть до ' + r.dueAt : ''),
      ),
    ),
  ];
  const history = doc.revisions.map((r) =>
    row(
      'v' + r.version + ' · ' + actions[r.action],
      [
        organization(r.organizationId),
        r.at,
        r.authorId,
        'Количество: ' + r.declaredQuantity,
        r.note,
        r.evidence ? 'SHA-256 ' + r.evidence.sha256 : '',
      ]
        .filter(Boolean)
        .join('\n'),
    ),
  );
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
 <title>${title}</title><style>
 @page{size:A4;margin:16mm}body{font:14px/1.45 system-ui;color:#142e33;max-width:780px;margin:2em auto}
 header{letter-spacing:3px;color:#087765;font-weight:bold;border-bottom:3px solid;padding-bottom:10px}
 table{width:100%;border-collapse:collapse;table-layout:fixed}tr{break-inside:avoid}
 td,th{padding:7px 0;text-align:left;vertical-align:top;border-bottom:1px solid #ccd7d6;overflow-wrap:anywhere;white-space:pre-wrap}
 th{width:30%;padding-right:12px}h2{break-after:avoid}footer{margin-top:2em;font-size:12px}
 </style></head><body><header>RETCON</header><h1>${title}</h1>
 <table>${data.join('')}</table><h2>История согласования</h2><table>${history.join('')}</table>
 <footer>Внутренняя запись Retcon. Изменение акта не меняет складские и денежные операции.</footer></body></html>`;
}
