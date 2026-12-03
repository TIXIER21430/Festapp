import React, {useRef, useState} from 'react';
import {classifyDocument, documentKinds, makeOcrWorker} from './lib/documentScan.js';
import {MAX_FILE_BYTES, pdfText, supportedFiles} from './lib/festAssistant.js';

const extensions = {'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'};

export default function AssistantScan({events, onArchive, onAttachment, onQuestion, onBack, locked}) {
  const pending = useRef(false);
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('Autre document');
  const [eventId, setEventId] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');

  async function scan(event) {
    const next = event.target.files[0];
    event.target.value = '';
    if (!next || pending.current) return;
    if (!supportedFiles.includes(next.type) || !next.size || next.size > MAX_FILE_BYTES) {
      setMessage('Choisis une photo JPEG, PNG ou WebP, ou un PDF de 8 Mo maximum.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setSaved(false);
    setMessage('');
    setFile(next);
    onAttachment({file: next, text: '', reading: true});
    setTitle(next.name.replace(/\.[^.]+$/, ''));
    setText('');
    setKind('Autre document');
    setEventId('');
    let worker;
    try {
      async function ocr(image) {
        worker ||= await makeOcrWorker();
        const result = await worker.recognize(image);
        return result.data.text.trim();
      }
      const result = next.type === 'application/pdf' ? await pdfText(next, ocr) : await ocr(next);
      if (!result.trim()) throw new Error('Aucun texte lisible. Tu peux reprendre la photo ou classer le document à la main.');
      const proposal = classifyDocument(result, events);
      setText(result.slice(0, 18000));
      onAttachment({file: next, text: result.slice(0, 18000), reading: false});
      setKind(proposal.kind);
      setEventId(proposal.eventId);
      if (proposal.kind !== 'Autre document') setTitle(proposal.kind + ' — ' + next.name.replace(/\.[^.]+$/, ''));
    } catch (error) {
      onAttachment({file: next, text: '', reading: false});
      setMessage(error.message || 'Lecture impossible. Tu peux classer le document à la main.');
    } finally {
      try {await worker?.terminate();} catch {}
      pending.current = false;
      setBusy(false);
    }
  }

  function downloadOriginal() {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    const name = title.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 140);
    link.download = (name || 'Document') + '.' + extensions[file.type];
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function archive(event) {
    event.preventDefault();
    if (pending.current || !title.trim() || saved) return;
    pending.current = true;
    setBusy(true);
    setMessage('');
    try {
      await onArchive({file, title: title.trim(), kind, eventId});
      setSaved(true);
      setMessage(file.type === 'application/pdf'
        ? 'Fiche classée dans Archives. Télécharge le PDF pour conserver le fichier.'
        : 'Photo classée dans Archives avec sa fiche.');
    } catch (error) {
      setMessage(error.message || 'Le classement a échoué.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <section className="fest-assistant-scan">
    <div className="fest-assistant-toolbar"><button type="button" className="secondary" disabled={busy || locked} onClick={onBack}>{file ? "Retirer le document" : "Fermer"}</button></div>

    <div className="fest-assistant-toolbar">
      <label className="fest-assistant-attachment">📷 Prendre une photo<input aria-label="Prendre une photo" type="file" accept="image/*" capture="environment" disabled={busy || locked} onChange={scan}/></label>
      <label className="fest-assistant-attachment">Choisir un fichier<input aria-label="Choisir un fichier" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={busy || locked} onChange={scan}/></label>
    </div>
    {busy && <p role="status">Traitement du document…</p>}
    {message && <p role="status">{message}</p>}
    {file && !busy && <>
      <p role="status"><strong>Que veux-tu que je fasse de ce document ?</strong></p>
      <div className="fest-assistant-toolbar">
        <button type="button" className="secondary" disabled={locked} onClick={() => onQuestion('Résume ce document et indique les points importants.')}>Résumer</button>
        <button type="button" className="secondary" disabled={locked} onClick={() => onQuestion('Traduis ce document en français.')}>Traduire</button>
      </div>
      {text && <details><summary>Texte reconnu</summary><pre>{text}</pre></details>}
      <details><summary>Classer dans les archives</summary>
      <form className="fest-assistant-scan-form" onSubmit={archive}>
        <label>Titre<input required maxLength={140} value={title} onChange={event => setTitle(event.target.value)} disabled={saved || locked}/></label>
        <label>Type<select value={kind} onChange={event => setKind(event.target.value)} disabled={saved || locked}>{documentKinds.map(value => <option key={value}>{value}</option>)}</select></label>
        <label>Manifestation<select value={eventId} onChange={event => setEventId(event.target.value)} disabled={saved || locked}>
          <option value="">À préciser</option>{events.map(item => <option key={item.id} value={item.id}>{item.values[0]}{item.values[1] ? ' — ' + item.values[1] : ''}</option>)}
        </select></label>
        <div className="fest-assistant-toolbar">
          <button type="button" className="secondary" onClick={downloadOriginal}>Télécharger le fichier</button>
          {onArchive && !saved && <button type="submit" disabled={locked}>{file.type === 'application/pdf' ? 'Classer la fiche PDF' : 'Classer la photo'}</button>}
        </div>
      </form>
      </details>
    </>}
  </section>;
}
