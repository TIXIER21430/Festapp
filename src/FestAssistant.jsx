import React, {useEffect, useRef, useState} from 'react';
import {assistantClient} from './lib/assistantSession.js';
import {cloudAnswer, committeeSources, historyForModel, localAnswer, photographForModel, publicSources} from './lib/festAssistant.js';
import AssistantScan from './AssistantScan.jsx';
import './festAssistant.css';

const suggestions = [
  'Prépare un brouillon Facebook pour notre prochain vide-grenier.',
  'Propose les quantités de pâte à crêpes pour 80 personnes.',
  'Prépare une liste de courses pour la buvette de 120 personnes.',
];
const newThread = () => ({id: crypto.randomUUID(), messages: []});

function loadHistory(key) {
  try {
    const history = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(history) ? history.filter(thread => typeof thread?.id === 'string' && Array.isArray(thread.messages)) : [];
  } catch {
    return [];
  }
}

function download(text) {
  const url = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'fest-assistant.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function FestAssistant({open, onClose, data, onSource, onArchive, events, account}) {
  const key = 'festapp.assistant.history.v1.' + (account || 'guest');
  const [history, setHistory] = useState(() => loadHistory(key));
  const [thread, setThread] = useState(newThread);
  const [question, setQuestion] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [shareDocument, setShareDocument] = useState(false);
  const file = attachment?.file;
  const isPhoto = Boolean(file?.type.startsWith('image/'));
  const documentReadable = isPhoto || Boolean(attachment?.text);
  const encodedPhoto = useRef(null);
  const questionField = useRef(null);
  const [partial, setPartial] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [cloud, setCloud] = useState(Boolean(assistantClient && account));
  const [loginBusy, setLoginBusy] = useState(false);
  const [web, setWeb] = useState(false);
  const [localAvailability, setLocalAvailability] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const dialog = useRef(null);
  const results = useRef(null);
  const request = useRef(null);
  const speech = useRef(null);
  const model = globalThis.LanguageModel;
  const recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;

  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
    if (!open) return;
    let active = true;
    fetch('/api/assistant/chat', {cache: 'no-store'}).then(response => response.json())
      .then(settings => {if (active) setCloudAvailable(settings.cloudAvailable === true);}).catch(() => {});
    model?.availability().then(value => {if (active) setLocalAvailability(value);}).catch(() => {});
    return () => {active = false; speech.current?.abort();};
  }, [open, model]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (results.current && sending) results.current.scrollTop = results.current.scrollHeight;
  }, [partial, sending]);

  async function signIn(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setLoginBusy(true);
    try {
      const {error: loginError} = await assistantClient.auth.signInWithPassword({
        email: String(form.get('email')).trim(), password: String(form.get('password')),
      });
      if (loginError) throw loginError;
    } catch {
      setError('Connexion refusée. Vérifie les identifiants de ton compte FEST’APP habituel.');
    } finally {
      setLoginBusy(false);
    }
  }

  function attach(next) {
    setAttachment(next);
    if (next.reading) {setShareDocument(false); encodedPhoto.current = null;}
    requestAnimationFrame(() => {if (results.current) results.current.scrollTop = results.current.scrollHeight;});
    setError('');
  }

  function removeAttachment() {
    setAttachment(null);
    encodedPhoto.current = null;
    setShareDocument(false);
    setScanOpen(false);
  }

  function dictate() {
    try {
      speech.current?.abort();
      const session = new recognition();
      speech.current = session;
      if (!('processLocally' in session)) {
        setError('La dictée hors ligne est indisponible sur ce navigateur. Tu peux utiliser le micro de ton clavier.');
        return;
      }
      session.processLocally = true;
      session.lang = 'fr-FR';
      session.onresult = event => {
        const words = event.results[0][0].transcript;
        setQuestion(previous => (previous + ' ' + words).trim().slice(0, 4000));
        setStatus('');
      };
      session.onend = () => setStatus('');
      session.onerror = () => setError('Dictée indisponible. Vérifie l’accès au micro et le pack français hors ligne.');
      session.start();
      setStatus('Écoute en cours…');
    } catch {
      setError('Impossible de démarrer la dictée.');
    }
  }

  function save(next) {
    const updated = [next, ...history.filter(item => item.id !== next.id)].slice(0, 20);
    setThread(next);
    setHistory(updated);
    try {
      localStorage.setItem(key, JSON.stringify(updated));
    } catch {
      setStatus('Historique disponible pour cette session seulement.');
    }
  }

  async function send(event) {
    event.preventDefault();
    const content = question.trim();
    if (!content || request.current || (!isPhoto && attachment?.reading)) return;
    if (useCloud && file && (!documentReadable || !shareDocument)) {
      setError(documentReadable ? 'Autorise l’envoi de ce document pour poser une question dessus.' : 'Le texte du document est illisible. Reprends la photo ou choisis un autre fichier.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setSending(true);
    setError('');
    setStatus('');
    setPartial('');
    const current = {role: 'user', content};
    const messages = historyForModel([...thread.messages, current]);
    const sources = useCloud ? [] : committeeSources(content, data);
    if (!useCloud && attachment?.text) sources.push({title: file.name, label: 'Document joint', content: attachment.text});
    try {
      if (web && !useCloud) sources.push(...await publicSources(content, controller.signal));
      let response;
      if (useCloud) {
        const {data: session} = await assistantClient.auth.getSession();
        if (!session.session?.access_token) throw new Error('Connecte-toi à FEST’APP avant d’utiliser le moteur hébergé.');
        if (isPhoto && !encodedPhoto.current) encodedPhoto.current = await photographForModel(file);
        response = await cloudAnswer(session.session.access_token, messages, controller.signal, setPartial,
          file ? {name: file.name.slice(0, 255), text: isPhoto ? '' : attachment.text, image: isPhoto ? encodedPhoto.current : undefined} : undefined);
      } else {
        response = await localAnswer(model, messages, {file: isPhoto || !attachment?.text ? file : undefined, sources, signal: controller.signal, onProgress: setPartial});
      }
      const citations = sources.map(({title, module, label, url}) => ({title, module, label, url}));
      if (file && (useCloud || !attachment.text)) citations.push({title: file.name, label: 'Fichier ajouté'});
      save({...thread, cloud: useCloud, messages: [...thread.messages, current, {role: 'assistant', content: response, citations}].slice(-30)});
      setQuestion('');
      setWeb(false);
      requestAnimationFrame(() => {if (results.current) results.current.scrollTop = results.current.scrollHeight;});
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.name === 'NotSupportedError' ? 'Le moteur local ne prend pas en charge ce type de question sur cet appareil.' : failure.message);
    } finally {
      request.current = null;
      setPartial('');
      setSending(false);
    }
  }

  async function share(text, copy = false) {
    try {
      if (!copy && navigator.share) await navigator.share({title: 'FEST’ASSISTANT', text});
      else {
        await navigator.clipboard.writeText(text);
        setStatus('Réponse copiée.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') setStatus('Partage indisponible. Tu peux télécharger la réponse.');
    }
  }

  function switchThread(next) {
    setThread(next);
    setCloud(Boolean(hosted && account && (next.cloud ?? true)));
    setWeb(false);
    setQuestion('');
    removeAttachment();
    setShowHistory(false);
    setError('');
    setStatus('');
  }

  const hosted = cloudAvailable && assistantClient;
  const useCloud = Boolean(hosted && account && cloud);
  const unavailable = !model || localAvailability === 'unavailable';
  return <dialog ref={dialog} className="fest-assistant" onCancel={event => {event.preventDefault(); onClose();}} aria-labelledby="fest-assistant-title">
    <header>
      <div><h2 id="fest-assistant-title">FEST’ASSISTANT</h2><small>{useCloud ? 'Moteur hébergé · essai gratuit' : 'IA sur cet appareil · 0 €'}</small></div>
      <button type="button" className="secondary" onClick={onClose} aria-label="Fermer l’assistant">✕</button>
    </header>
    <div className="fest-assistant-toolbar">
      <button type="button" className="secondary" disabled={sending} onClick={() => switchThread(newThread())}>Nouvelle discussion</button>
      <button type="button" className="secondary" disabled={sending} aria-expanded={showHistory} onClick={() => setShowHistory(value => !value)}>Historique</button>
    </div>
    {showHistory && <section className="fest-assistant-history" aria-label="Historique privé sur cet appareil">
      {history.length ? history.map(item => <button key={item.id} type="button" className="secondary" onClick={() => switchThread(item)}>{item.messages[0]?.content.slice(0, 100)}</button>) : <p>Aucune discussion enregistrée.</p>}
    </section>}
    <div className="fest-assistant-results" ref={results} role="log" aria-live={sending ? 'off' : 'polite'}>
      {!thread.messages.length && !scanOpen && <div className="fest-assistant-empty">
        <h3>Que veux-tu préparer ?</h3>
        <div>{suggestions.map(text => <button type="button" key={text} className="secondary" disabled={sending} onClick={() => setQuestion(text)}>{text}</button>)}</div>
      </div>}
      {thread.messages.map((message, index) => <article key={index} data-role={message.role}>
        <strong>{message.role === 'user' ? 'Toi' : 'Assistant'}</strong>
        <p>{message.content}</p>
        {!!message.citations?.length && <ul aria-label="Sources consultées">{message.citations.map(({title, label, module, url}, i) =>
          <li key={i}>{module ? <button type="button" className="secondary" onClick={() => onSource(module)}>[{i + 1}] {title} · {label}</button> : url ? <a href={url} target="_blank" rel="noreferrer">[{i + 1}] {title} · {label}</a> : <span>[{i + 1}] {title}</span>}</li>)}</ul>}
        {message.role === 'assistant' && <div className="fest-assistant-toolbar">
          <button type="button" className="secondary" onClick={() => share(message.content, true)}>Copier</button>
          <button type="button" className="secondary" onClick={() => download(message.content)}>Télécharger</button>
          <button type="button" className="secondary" onClick={() => share(message.content)}>Partager</button>
        </div>}
      </article>)}
      {scanOpen && <AssistantScan locked={sending} events={events} onArchive={onArchive} onAttachment={attach}
        onQuestion={value => {setQuestion(value); questionField.current?.focus();}} onBack={removeAttachment}/>}
      {sending && <article data-role="assistant"><strong>Assistant</strong><p>{partial || 'Préparation de la réponse… Le premier démarrage peut télécharger le modèle local.'}</p></article>}
    </div>
    {hosted && !account && <form className="fest-assistant-form" onSubmit={signIn}>
      <strong>Connecte-toi avec ton compte FEST’APP</strong>
      <label>Adresse e-mail FEST’APP<input name="email" type="email" autoComplete="username" required/></label>
      <label>Mot de passe FEST’APP<input name="password" type="password" autoComplete="current-password" required/></label>
      <button type="submit" disabled={loginBusy}>{loginBusy ? 'Connexion…' : 'Me connecter'}</button>
      {error && <p role="alert">{error}</p>}
    </form>}
    {(!hosted || account || !unavailable) && <form className="fest-assistant-form" onSubmit={send}>
      {hosted && account && <label className="fest-assistant-toggle"><input type="checkbox" checked={cloud} disabled={sending || thread.messages.length > 0} onChange={event => setCloud(event.target.checked)}/> Moteur hébergé, questions fictives uniquement</label>}
      {!useCloud && !unavailable && <label className="fest-assistant-toggle"><input type="checkbox" checked={web} disabled={sending} onChange={event => setWeb(event.target.checked)}/> Consulter Wikipédia avec cette question</label>}
      {web && !useCloud && <p className="fest-assistant-note">La question est envoyée à Wikipédia. Utilise uniquement des termes publics.</p>}
      {!useCloud && unavailable && <p className="fest-assistant-note">L’IA intégrée de Chrome est indisponible sur cet appareil.</p>}
      {useCloud && <p className="fest-assistant-note">Les messages de cette discussion sont transmis à OpenRouter. Utilise des données fictives.</p>}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {file && <p><strong>Document associé</strong> · {file.name}</p>}
      {useCloud && file && documentReadable && <label className="fest-assistant-toggle">
        <input type="checkbox" checked={shareDocument} disabled={sending} onChange={event => setShareDocument(event.target.checked)}/>
        {isPhoto ? 'Cette photo est non confidentielle. J’autorise l’envoi de l’image à OpenRouter.' : 'Ce document est non confidentiel. J’autorise l’envoi de son texte reconnu à OpenRouter.'}
      </label>}
      <textarea ref={questionField} aria-label="Ta question" placeholder={file ? 'Pose une question sur ce document…' : 'Pose une question…'} rows={2} maxLength={4000} value={question} onChange={event => setQuestion(event.target.value)} disabled={sending}/>
      <div className="fest-assistant-toolbar">
        <button type="button" className="secondary fest-assistant-plus" aria-label="Ajouter un document" aria-expanded={scanOpen}
          disabled={sending || attachment?.reading} onClick={() => scanOpen ? removeAttachment() : setScanOpen(true)}>+</button>
        {!useCloud && !sending && recognition && <button type="button" className="secondary" onClick={dictate}>Dicter</button>}
        {sending ? <button type="button" onClick={() => request.current?.abort()}>Arrêter</button> : <button type="submit" disabled={!question.trim() || (!isPhoto && attachment?.reading) || (!useCloud && unavailable) || (useCloud && file && (!documentReadable || !shareDocument))}>Envoyer</button>}
      </div>
    </form>}
  </dialog>;
}
