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
    {role: 'user', content: 'Quelle forme voit-on sur cette photo ?'},
    {role: 'assistant', content: 'Je vois une forme géométrique.'},
    {role: 'user', content: 'De quelle couleur est la forme ? Réponds en un mot, en français.'},
  ];
  const messages = withDocumentContext(followup, {
    name: 'illustration-fictive.jpg',
    image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCABwAHADASIAAhEBAxEB/8QAGwABAAIDAQEAAAAAAAAAAAAAAAYHBAUIAwL/xAAuEAABAwQCAQIDCAMAAAAAAAABAAIRAwQFIQYSMQdBIjNxFTJRUoKRksETI0L/xAAaAQEAAwEBAQAAAAAAAAAAAAAAAQQFAgMG/8QAIxEAAgIBBAICAwAAAAAAAAAAAAECAxEEEhMxBUEhgUKxwf/aAAwDAQACEQMRAD8Av9ERAEREAREQBF8VatOhRfVq1G06TGlz3vMBoGySfYLysb61yVlSvLOs2tb1m9mPb4I/o+xB2DpCMrODIREQkIiIAiIgCIiAIiIAiLEyeRt8TjLm/undaNvTL3bAJjwBJAkmAB7khOiG0llkI9U+Stx+KGEt3uF3eNDqpAI60ZM7kbcREb12mJC1XpPyVrHP49dPcS9xqWmiQDBL2zOhrsNRPbckKvc5lq2czd3kq46vuKnYN0erRprZAEwABMbhYlrc1rK7o3Vu/pWo1G1KboBhwMgwdeQqDufJuMOWrfPyLr+HUiLVccztvyPCUMlbt6d5bUpFwcabx5aY/ceJBBgStqryaayjcjJSWV0ERFJIREQBERAEREAVUerHJWvczj1q9wLHCpd6IBMAsbM7G+x1E9dyCrC5HnbfjmEr5K4b36Q2nSDg01Hnw0T+58wATBhc4XVzWvbutdXD+9atUdUqOgCXEyTA15KraizC2ozvIX7Y8a7f6PJERUjGJ76X8lbicw7F3T3C1v3NbT0SG1phup0HTBMeQ3wAVdi5WXQnCOTN5NgWVahi9t4pXLSWy50ffgeA7fsNgj2lXNNZ+LNfx9+VxP6JKiIrRphERAEREARFF+d8ldxrj7qtu9ov7h3+O3BAMH/p0E7AH1ElsiColJRWWczmoRcn0iuPU3kzsvm3YugYs7Co5pILv9lXw4kHXwmWj9RmCoKiLMlJyeWfN22Oybm/YREXJ5hSXhHJncZzzKtQzZXEUrlpLoa2fvwPJbv2OiR7yo0imMnF5R3CbhJSj2jqlFAvS/krsth3Yu6e03Vg1raegC6jEN1Oy2IJjwW+SSp6tOElJZR9HVYrIKa9hERdHoEREAXPHNOSVOScgrVm1XOsaLjTtWE6DPHYCBt0TsT4HsFZHqpyH7OwjMTb1Iub75nV220R58GR2OvBBAeFSqp6mz52oyPIX5fEvsIiKqZgREQBERAbLAZu64/mKGQtXOBY4CoxroFVk/Ew6Oj9NGD5AXSVrc0b20o3Vu/vRrU21KboIlpEgwd+CuW1avpJyH5+AuKn41rXs7+bBJ/UAB+clWdPZh7X7NHQX7Zcb6ZaiIiumyF5XVzRsrStdXD+lGjTdUqOgmGgSTA34C9VVfq3yH5GAt6n4Vrrq7+DDB/UQR+QhcWT2RyeN9qqg5srzP5u65BmK+QunOJe4imxzpFJk/CwaGh9NmT5JWtRFmN5eWfOSk5PLCIiEBERAEREAWRY311jb2leWdZ1G4ou7Me3yD/Y9iDojSx0QlPHyjpnB5ajnMJaZKgOrLin2Ldnq4ac2SBMEETG4WwVK+lfIfs7NvxNxUi2vvl9nabWHjyYHYa8EkhgV1LSqnvjk+h013NWpe/YREXoWAiIgCIiAIiIAiIgCIiAIiID/9k=',
  });
  await sendCompletion(sink, async attempt => {
    const result = await openRouter(settings, messages, fetch, attempt > 0);
    console.log('FEST’ASSISTANT smoke: statut fournisseur ' + result.status);
    if (!result.ok) {
      const payload = await result.clone().json().catch(() => ({}));
      const message = String(payload.error?.message || '');
      console.log('FEST’ASSISTANT smoke: ' + (/upstream|provider returned|provider is currently/i.test(message)
        ? 'fournisseur saturé' : /quota|free-models-per-|daily/i.test(message) ? 'quota du compte' : 'refus du routeur'));
    }
    return result;
  });
  const reply = output.split('\n').filter(line => line.startsWith('data: {'))
    .map(line => JSON.parse(line.slice(6)).choices[0].delta.content).join('');
  if (failed || !output.includes('data: [DONE]') || !/\bvert(?:e)?\b/i.test(reply)) throw new Error('incomplete');
  console.log('FEST’ASSISTANT smoke: couleur vérifiée sur la relance d’une image sans texte.');
} catch {
  console.error('FEST’ASSISTANT smoke: réponse OpenRouter incomplète ou indisponible.');
  process.exitCode = 1;
}
