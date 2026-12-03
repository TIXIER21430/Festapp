const types = [
  ['Facture', /\b(facture|net a payer|total ttc)\b/, /\b(facture)\b/],
  ['Devis', /\b(devis|bon pour accord)\b/, /\b(devis)\b/],
  ['Bon de livraison', /\b(bon de livraison|bordereau de livraison)\b/],
  ['Reçu', /\b(recu|ticket de caisse|justificatif de paiement)\b/, /\b(ticket de caisse)\b/],
  ['Courrier', /\b(courrier|objet\s*:|madame, monsieur)\b/],
];

const normalize = value => String(value ?? '').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[-_\s]+/g, ' ').trim();

export const documentKinds = [...types.map(([kind]) => kind), 'Autre document'];

export function classifyDocument(text, events) {
  const clean = normalize(text);
  const title = normalize(text.split('\n').slice(0, 5).join(' '));
  const preferred = types.find(([, , header]) => header?.test(title));
  const kind = (preferred || types.find(([, pattern]) => pattern.test(clean)))?.[0] || 'Autre document';
  const matches = events.filter(({values}) => {
    const name = normalize(values?.[0]);
    return name.length >= 5 && (' ' + clean.replace(/[^a-z0-9 ]/g, ' ') + ' ').includes(' ' + name + ' ');
  });
  return {kind, eventId: matches.length === 1 ? matches[0].id : ''};
}

export async function makeOcrWorker() {
  const [{createWorker}, {default: workerPath}, {default: corePath}] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
  ]);
  const languagePath = import.meta.env.DEV
    ? '/node_modules/@tesseract.js-data/fra/4.0.0_best_int'
    : import.meta.env.BASE_URL + 'ocr';
  return createWorker('fra', 1, {
    workerPath, corePath, langPath: new URL(languagePath, location.origin).href,
    workerBlobURL: false, cacheMethod: 'none',
  });
}
