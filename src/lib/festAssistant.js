import {SYSTEM} from '../../server/assistant.js';

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const supportedFiles = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

export function historyForModel(messages) {
  const all = messages.slice(-9);
  while (all[0]?.role === 'assistant') all.shift();
  const recent = all.map(({role, content}) => ({role, content: content.slice(0, 4000)}));
  while (recent.length > 1 && recent.reduce((size, item) => size + item.content.length, 0) > 16000) recent.splice(0, 2);
  return recent;
}

export function committeeSources(question, data) {
  const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const common = new Set(['avec','combien','comment','dans','des','donner','donne','faire','fais','moi','notre','nous','pour','peux','quelles','quelle','quels','quel','recette','recettes','manifestations','manifestation','comite','festapp','retrouve','sur','une','les','cette','liste']);
  const words = [...new Set(normalize(question).match(/[a-z0-9]{3,}/g) || [])].filter(word => !common.has(word));
  if (!words.length) return [];
  return [['events', 'Manifestations'], ['recipes', 'Recettes'], ['archives', 'Archives'], ['equipment', 'Matériel']]
    .flatMap(([module, label]) => (data[module] || []).filter(row => Array.isArray(row.values)).map(row => {
      const title = String(row.values[0] || label).slice(0, 160);
      const content = row.values.filter(value => typeof value === 'string').join(' · ').slice(0, 1400);
      const score = words.reduce((sum, word) => sum + (normalize(title).includes(word) ? 3 : Number(normalize(content).includes(word))), 0);
      return {module, label, title, content, score};
    }))
    .filter(source => source.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
}

export async function pdfText(file, recognize) {
  const [{getDocument, GlobalWorkerOptions}, worker] = await Promise.all([
    import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: true});
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 12) throw new Error('Choisis un PDF de 12 pages maximum ou divise-le en plusieurs fichiers.');
    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const {items} = await page.getTextContent();
      let pageText = items.map(item => item.str || '').join(' ').trim();
      if (!pageText && recognize) {
        if (pdf.numPages > 3) throw new Error('Les PDF scannés sont limités à 3 pages. Découpe le PDF ou photographie les pages à classer.');
        const viewport = page.getViewport({scale: 1.8});
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        if (canvas.width * canvas.height > 10000000) throw new Error('Page trop grande pour être lue sur cet appareil.');
        await page.render({canvas, viewport}).promise;
        pageText = await recognize(canvas);
      }
      if (!pageText) throw new Error(`La page ${number} ne contient pas de texte lisible. Ajoute une photo de cette page pour l’analyser.`);
      pages.push(`Page ${number} : ${pageText}`);
    }
    const text = pages.join('\n');
    if (text.length > 18000) throw new Error('Le texte du PDF est trop long. Divise-le en extraits plus courts.');
    return text;
  } finally {
    await task.destroy();
  }
}

export async function localAnswer(model, messages, {file, sources, signal, onProgress}) {
  const expectedInputs = file?.type.startsWith('image/') ? [{type: 'text'}, {type: 'image'}] : [{type: 'text'}];
  const options = {expectedInputs, initialPrompts: [{role: 'system', content: SYSTEM}], signal};
  if (!model) throw new Error('Le moteur local exige un navigateur et un appareil compatibles avec l’IA intégrée de Chrome.');
  const sessionPromise = model.create(options);
  const session = await sessionPromise;
  try {
    const context = sources.map(({title, content}, index) => ({reference: index + 1, title, content}));
    if (file?.type === 'application/pdf') context.push({reference: context.length + 1, title: file.name, content: await pdfText(file)});
    const question = {conversation: messages, sources_non_fiables: context};
    const prompt = [{type: 'text', value: JSON.stringify(question)}];
    if (file?.type.startsWith('image/')) {
      context.push({reference: context.length + 1, title: file.name, content: 'Image jointe au message'});
      prompt[0].value = JSON.stringify(question);
      prompt.push({type: 'image', value: file});
    }
    let text = '';
    for await (const chunk of session.promptStreaming([{role: 'user', content: prompt}], {signal})) {
      text += chunk;
      onProgress(text);
    }
    if (!text.trim()) throw new Error('Le moteur local n’a renvoyé aucun texte.');
    return text;
  } finally {
    session.destroy();
  }
}

export async function photographForModel(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const drawing = canvas.getContext('2d');
    drawing.fillStyle = '#fff';
    drawing.fillRect(0, 0, canvas.width, canvas.height);
    drawing.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL('image/jpeg', 0.82);
    if (!image.startsWith('data:image/jpeg;base64,') || image.length > 2400000) {
      throw new Error('Photo trop lourde pour le moteur gratuit.');
    }
    return image;
  } finally {
    bitmap.close();
  }
}

export async function cloudAnswer(token, messages, signal, onProgress, attachment) {
  const response = await fetch('/api/assistant/chat', {
    method: 'POST', signal,
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
    body: JSON.stringify({messages, attachment}),
  });
  if (!response.ok) {
    const {error} = await response.json().catch(() => ({}));
    throw new Error(error || 'Le moteur hébergé est indisponible.');
  }
  let pending = '', text = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') {
        if (!text.trim()) throw new Error('Le moteur hébergé n’a renvoyé aucun texte.');
        return text;
      }
      const event = JSON.parse(data);
      if (event.error || event.choices?.[0]?.finish_reason === 'error') throw new Error('Le moteur hébergé a interrompu sa réponse.');
      text += event.choices?.[0]?.delta?.content || '';
      onProgress(text);
    }
  }
  throw new Error('La réponse a été interrompue.');
}

export async function publicSources(question, signal, request = fetch) {
  const params = new URLSearchParams({
    origin: '*', action: 'query', format: 'json', generator: 'search',
    gsrsearch: question.slice(0, 250), gsrlimit: '3', prop: 'extracts|info',
    exintro: '1', explaintext: '1', exchars: '1100', inprop: 'url',
  });
  const result = await request('https://fr.wikipedia.org/w/api.php?' + params, {signal, credentials: 'omit', referrerPolicy: 'no-referrer'});
  if (!result.ok) throw new Error('Recherche Wikipédia indisponible.');
  const payload = await result.json();
  if (payload.error) throw new Error('Wikipédia n’a pas pu traiter la recherche.');
  return Object.values(payload.query?.pages || {})
    .filter(row => typeof row.title === 'string' && typeof row.extract === 'string' && /^https:\/\/fr\.wikipedia\.org\//.test(row.fullurl || ''))
    .sort((a, b) => a.index - b.index)
    .map(row => ({title: row.title, content: row.extract.slice(0, 1100), url: row.fullurl, label: 'Wikipédia'}));
}
