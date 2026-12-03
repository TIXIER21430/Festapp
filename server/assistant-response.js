export async function* completionText(response) {
  if (!response.body) return;
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      const event = JSON.parse(data);
      if (event.error || event.choices?.[0]?.finish_reason === 'error') {
        throw new Error('Réponse interrompue par le moteur.');
      }
      const text = event.choices?.[0]?.delta?.content;
      if (typeof text === 'string' && text) yield text;
    }
  }
  throw new Error('Flux interrompu.');
}

export async function sendCompletion(res, complete) {
  for (let attempt = 0; attempt < 2; attempt++) {
    let output = false;
    let response;
    try {
      response = await complete(attempt);
    } catch (error) {
      if (attempt === 0 && !res.destroyed) continue;
      throw error;
    }
    if (!response.ok) {
      if (attempt === 0 && [404, 429, 502, 503].includes(response.status)) continue;
      const limited = [402, 429].includes(response.status);
      return res.status(limited ? 429 : 503).json({
        error: limited ? 'Moteur gratuit momentanément saturé. Réessaie dans un instant.' : 'Moteur gratuit indisponible.',
      });
    }
    try {
      for await (const text of completionText(response)) {
        if (res.destroyed) return;
        if (!output && !text.trim()) continue;
        if (!output) res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        output = true;
        res.write('data: ' + JSON.stringify({choices: [{delta: {content: text}}]}) + '\n\n');
      }
    } catch (error) {
      if (output) throw error;
      if (attempt === 0) continue;
    }
    if (output) return res.end('data: [DONE]\n\n');
  }
  return res.status(503).json({error: 'Le moteur gratuit n’a pas terminé sa réponse. Ta question a été conservée pour réessayer.'});
}
