import {openRouter, assistantConfig, withDocumentContext} from './assistant.js';
import {sendCompletion} from './assistant-response.js';

if (process.env.FEST_ASSISTANT_SMOKE !== 'true') process.exit(0);

const settings = assistantConfig(process.env);
if (!settings) {
  console.error('FEST’ASSISTANT smoke: configuration Preview indisponible.');
  process.exit(1);
}

try {
  let output = '';
  let failed = false;
  const sink = {
    setHeader() {},
    write(chunk) {output += chunk;},
    end(chunk) {output += chunk;},
    status(code) {failed = true; console.error('FEST’ASSISTANT smoke: HTTP ' + code); return this;},
    json() {},
  };
  const followup = [
    {role: 'user', content: 'De quel type de document s’agit-il ?'},
    {role: 'assistant', content: 'Il s’agit d’une facture fictive.'},
    {role: 'user', content: 'Quel est le total TTC ? Réponds avec le montant exact et la devise.'},
  ];
  const messages = withDocumentContext(followup, {
    name: 'facture-fictive.jpg',
    text: 'Facture de vérification fictive. Total HT 144,93 EUR. TVA 28,99 EUR. Total TTC 173,92 EUR.',
  });
  await sendCompletion(sink, async attempt => {
    const result = await openRouter(settings, messages, fetch, attempt > 0);
    console.log('FEST’ASSISTANT smoke: statut fournisseur ' + result.status);
    return result;
  });
  const reply = output.split('\n').filter(line => line.startsWith('data: {'))
    .map(line => JSON.parse(line.slice(6)).choices[0].delta.content).join('');
  if (failed || !output.includes('data: [DONE]') || !/173[,.]92/.test(reply)) throw new Error('incomplete');
  console.log('FEST’ASSISTANT smoke: montant vérifié sur la relance d’un document fictif.');
} catch {
  console.error('FEST’ASSISTANT smoke: réponse OpenRouter incomplète ou indisponible.');
  process.exitCode = 1;
}
