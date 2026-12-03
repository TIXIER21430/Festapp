import {once} from 'node:events';
import {openRouter, assistantConfig, committeeMember, validatedMessages} from '../../server/assistant.js';

export const config = {maxDuration: 45};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const fail = (status, error) => res.status(status).json({error});
  const settings = assistantConfig(process.env);
  if (req.method === 'GET') return res.json({cloudAvailable: Boolean(settings)});
  if (req.method !== 'POST') return fail(405, 'Méthode non autorisée.');
  if (!settings) return fail(503, 'Le moteur hébergé gratuit est indisponible.');
  if (!req.headers.origin || ![process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_ENV === 'production' ? 'festapp-eosin.vercel.app' : undefined]
    .filter(Boolean).some(host => req.headers.origin === 'https://' + host)) return fail(403, 'Origine non autorisée.');
  if (!req.headers['content-type']?.startsWith('application/json')) return fail(415, 'Format non pris en charge.');
  const messages = validatedMessages(req.body);
  if (!messages) return fail(400, 'Question ou historique trop long.');
  try {
    if (!await committeeMember(settings, req.headers.authorization)) return fail(403, 'Connecte-toi avec un compte du comité autorisé.');
    const answer = await openRouter(settings, messages);
    if ([402, 429].includes(answer.status)) return fail(429, 'Quota gratuit épuisé. Réessaie plus tard.');
    if (!answer.ok || !answer.body) return fail(503, 'Modèle gratuit indisponible avec les conditions de confidentialité configurées.');
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    for await (const chunk of answer.body) {
      if (res.destroyed) break;
      if (!res.write(chunk)) await once(res, 'drain', {signal: AbortSignal.timeout(5000)});
    }
    res.end();
  } catch {
    if (!res.headersSent) return fail(503, 'Le moteur hébergé est temporairement indisponible.');
    res.end();
  }
}
