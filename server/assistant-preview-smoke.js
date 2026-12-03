import {openRouter, assistantConfig} from './assistant.js';

if (process.env.FEST_ASSISTANT_SMOKE !== 'true') process.exit(0);

const settings = assistantConfig(process.env);
if (!settings) {
  console.error('FEST’ASSISTANT smoke: configuration Preview indisponible.');
  process.exit(1);
}

try {
  const response = await openRouter(settings, [{
    role: 'user',
    content: 'Test fictif. Réponds exactement FESTAPP_OK et rien d’autre.',
  }]);
  if (!response.ok) {
    const {error} = await response.json().catch(() => ({}));
    const message = String(error?.message || '');
    const reason = /key.{0,30}limit|credit|budget/i.test(message) ? 'limite de crédit'
      : /free-models-per-|daily|per.day/i.test(message) ? 'quota du compte'
      : /upstream|provider returned|provider is currently/i.test(message) ? 'fournisseur saturé'
      : /no endpoints/i.test(message) ? 'aucun fournisseur compatible'
      : 'motif non classé';
    console.error('FEST’ASSISTANT smoke: OpenRouter HTTP ' + response.status + ' — ' + reason);
    process.exitCode = 1;
  } else {
    const body = await response.text();
    const events = body.split('\n').filter(line => line.startsWith('data: ') && line !== 'data: [DONE]')
      .map(line => JSON.parse(line.slice(6)));
    const answer = events.map(event => event.choices?.[0]?.delta?.content || '').join('');
    const completed = body.includes('data: [DONE]') && !events.some(event => event.error);
    if (!completed || !answer.includes('FESTAPP_OK')) throw new Error('incomplete');
    console.log('FEST’ASSISTANT smoke: vraie réponse OpenRouter vérifiée.');
  }
} catch {
  console.error('FEST’ASSISTANT smoke: réponse OpenRouter incomplète ou indisponible.');
  process.exitCode = 1;
}
