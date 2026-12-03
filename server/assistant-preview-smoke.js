import {openRouter, assistantConfig} from './assistant.js';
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
  await sendCompletion(sink, async attempt => {
    const result = await openRouter(settings, [{
    role: 'user',
    content: 'Prépare une liste de courses pour la buvette de 120 personnes.',
    }], fetch, attempt > 0);
    console.log('FEST’ASSISTANT smoke: statut fournisseur ' + result.status);
    return result;
  });
  if (failed || !output.includes('data: [DONE]') || !output.includes('"content"')) throw new Error('incomplete');
  console.log('FEST’ASSISTANT smoke: réponse réelle vérifiée sur la question buvette.');
} catch {
  console.error('FEST’ASSISTANT smoke: réponse OpenRouter incomplète ou indisponible.');
  process.exitCode = 1;
}
