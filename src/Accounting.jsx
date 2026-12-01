import React,{useRef,useState} from 'react';
import {ENTRY_NAMES,accountingCents,accountingFolders,entryTotals,eventFolder,
 exerciseReport,legacyEntry,parisDate,unimportedEntries} from './lib/accounting.js';
import {accountingFailure,validateAccountingPdf} from './lib/accountingApi.js';

const formatter=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'});
const euro=cents=>formatter.format(cents/100);
const PDF_ACCEPT='application/pdf,.pdf';

function download(blob,name){
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;link.download=name;
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30_000);
}

function exportReport(exercise,totals,details){
 const rows=[['Exercice','Dossier','Dépenses (€)','Recettes (€)','Résultat (€)','Achats provisoires (€)'],
  [exercise,'Total',totals.expenses,totals.revenues,totals.result,totals.pending],
  ...details.map(({name,expenses,revenues,result,pending})=>[exercise,name,expenses,revenues,result,pending])];
 const csv=rows.map((row,index)=>row.map((value,column)=>{
  if(index&&column>=2)return (value/100).toFixed(2).replace('.',',');
  const text=String(value);
  return '"'+(/^[=+\-@\s]/.test(text)?"'":"")+text.replaceAll('"','""')+'"';
 }).join(';')).join('\r\n');
 download(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}),`bilan-festapp-${exercise}.csv`);
}

function printReport(exercise,table,totals){
 const frame=document.createElement('iframe');
 frame.className='accounting-print-frame';
 frame.setAttribute('title','Bilan comptable à imprimer');
 document.body.append(frame);
 const documentToPrint=frame.contentDocument;
 documentToPrint.title=`FEST’APP — Bilan ${exercise}`;
 const title=documentToPrint.createElement('h1'), summary=documentToPrint.createElement('p');
 title.textContent=documentToPrint.title;
 summary.textContent=`Dépenses ${euro(totals.expenses)} · Recettes ${euro(totals.revenues)} · Résultat ${euro(totals.result)}`;
 const style=documentToPrint.createElement('style');
 style.textContent='body{font:12pt Arial,sans-serif}table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:6pt;text-align:left}tr{break-inside:avoid}button{all:unset}';
 documentToPrint.head.append(style);
 documentToPrint.body.append(title,summary,documentToPrint.importNode(table,true));
 const view=frame.contentWindow;
 view.addEventListener('afterprint',()=>frame.remove(),{once:true});
 view.focus();
 view.print();
 setTimeout(()=>frame.remove(),60_000);
}

function Money({label,name='amount',defaultValue,required=true}){
 return <label>{label}<input name={name} inputMode="decimal" placeholder="0,00" defaultValue={defaultValue} required={required}/></label>;
}

function Summary({totals}){
 return <dl className="accounting-totals">
  <div><dt>Dépenses</dt><dd>{euro(totals.expenses)}</dd></div>
  <div><dt>Recettes</dt><dd>{euro(totals.revenues)}</dd></div>
  <div><dt>Résultat</dt><dd>{euro(totals.result)}</dd></div>
  {!!totals.pending&&<div><dt>Dépenses provisoires</dt><dd>{euro(totals.pending)}</dd></div>}
 </dl>;
}

export default function Accounting({ledger,events,legacy,scope,onConnect}){
 const [folder,setFolder]=useState(scope?eventFolder(scope):'');
 const [exercise,setExercise]=useState(parisDate().slice(0,4));
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const [kind,setKind]=useState(folder==='income'?'revenue':'expense');
 const [historyOpen,setHistoryOpen]=useState(false);
 const lock=useRef(false);
 const insertion=useRef(null);
 const reportTable=useRef(null);
 const entryForm=useRef(null);
 const {api,ready,canWrite,entries,funds}=ledger;
 const folders=accountingFolders([...events,...ledger.events],entries,funds);
 const report=exerciseReport(entries,exercise);
 const isEvent=folder.startsWith('event:');
 const statement=folder==='bank';
 const rows=(report.byFolder.get(folder)||[]).sort((a,b)=>b.booked_on.localeCompare(a.booked_on));
 const totals=folder?entryTotals(rows):report.totals;
 const details=[...folders].filter(([key])=>key!=='bank').map(([key,name])=>({
  key,name,...entryTotals(report.byFolder.get(key)||[])
 }));
 const fund=funds.find(row=>row.folder_key===folder&&String(row.exercise)===exercise);
 const unimported=unimportedEntries([...legacy,...ledger.legacy],entries);
 const reconciled=new Set(entries.filter(row=>row.kind==='matched'||row.kind==='till_refund').map(row=>row.related_id));
 const sales=rows.filter(row=>row.kind==='till_sale'&&!reconciled.has(row.id));
 const defaultDate=exercise===parisDate().slice(0,4)?parisDate():exercise+'-01-01';

 async function act(action,success){
  if(lock.current)return false;
  lock.current=true;setBusy(true);setNotice('');
  try{await action();setNotice(success);return true;}
  catch(error){setNotice(accountingFailure(error));return false;}
  finally{lock.current=false;setBusy(false);}
 }
 function chooseFolder(key){
  setFolder(key);setNotice('');setKind(key==='income'?'revenue':'expense');
 }

 function openEntry(key){
  chooseFolder(key);
  requestAnimationFrame(()=>{
   entryForm.current?.scrollIntoView({block:'center'});
   entryForm.current?.elements.title?.focus({preventScroll:true});
  });
 }

 async function add(e){
  e.preventDefault();
  const form=e.currentTarget, values=new FormData(form);
  let committed=false;
  await act(async()=>{
   const title=values.get('title').trim();
   if(!title)throw new Error('Saisis un intitulé.');
   const candidate=values.get('pdf');
   const file=candidate?.size?candidate:null;
   const fileName=file?await validateAccountingPdf(file):null;
   if(statement&&!fileName)throw new Error('Sélectionne le relevé bancaire en PDF.');
   const entryKind=statement?'statement':kind;
   const linked=sales.find(row=>row.id===values.get('sale'));
   if(entryKind==='matched'&&!linked)throw new Error('Sélectionne la vente de caisse déjà comptabilisée.');
   const input={folder_key:folder,folder_name:folders.get(folder),booked_on:values.get('date'),
    title,kind:entryKind,amount_cents:statement?0:linked?.amount_cents??accountingCents(values.get('amount')),
    file_name:fileName,related_id:linked?.id??null};
   const signature=JSON.stringify(input);
   if(insertion.current?.signature!==signature)insertion.current={signature,id:crypto.randomUUID()};
   const row=await api.insert({id:insertion.current.id,...input});
   committed=true;insertion.current=null;
   if(file){
    try{await api.attach(row,file);}
    catch{throw new Error('Écriture enregistrée. Dépôt du PDF non confirmé. Tu peux le reprendre depuis le journal.');}
   }
  },statement?'Relevé déposé.':'Écriture enregistrée.');
  if(committed){form.reset();await ledger.refresh();}
 }

 async function attach(e,row){
  e.preventDefault();
  const form=e.currentTarget,file=new FormData(form).get('pdf');
  if(await act(()=>api.attach(row,file),'PDF enregistré.'))form.reset();
  await ledger.refresh();
 }

 async function confirmExpense(e,row){
  e.preventDefault();
  const values=new FormData(e.currentTarget);
  if(await act(()=>api.confirmExpense(row,values.get('date'),accountingCents(values.get('amount'))),
   'Dépense validée.'))await ledger.refresh();
 }

 async function importRow(e,row){
  e.preventDefault();
  const values=new FormData(e.currentTarget), parsed=legacyEntry(row);
  const targetFolder=values.get('folder'), targetKind=values.get('kind')||parsed.kind;
  const related=targetKind==='till_refund'
   ?entries.find(entry=>entry.source_id===parsed.original&&entry.kind==='till_sale')
   :targetKind==='matched'?entries.find(entry=>entry.id===values.get('sale')&&entry.kind==='till_sale'):null;
  if(await act(async()=>{
   if(targetKind==='till_refund'&&!related)throw new Error('Reprends d’abord la vente de caisse d’origine.');
   if(targetKind==='matched'&&!related)throw new Error('Sélectionne la vente de caisse déjà comptabilisée.');
   if(targetKind==='matched'&&related.folder_key!==targetFolder)throw new Error('Sélectionne le même dossier que la vente de caisse.');
   const id=related?.folder_key||targetFolder;
   await api.insert({id:crypto.randomUUID(),source_id:row.id,folder_key:id,
    folder_name:folders.get(id),booked_on:values.get('date'),title:row.values[0],kind:targetKind,
    amount_cents:accountingCents(values.get('amount')??String(parsed.cents/100)),
    payment:targetKind==='till_sale'?parsed.payment:null,related_id:related?.id??null});
  },'Écriture reprise dans le journal partagé.'))await ledger.refresh();
 }

 return <div className="accounting">
  {!api&&<p className="note">La comptabilité partagée est disponible sur une version reliée à Supabase. Les anciennes fiches restent accessibles ci-dessous.</p>}
  {api&&!ledger.signedIn&&<button type="button" onClick={onConnect}>Se connecter à l’espace du comité</button>}
  {ledger.error&&<p role="alert" className="note">{ledger.error} <button type="button" onClick={ledger.refresh}>Réessayer</button></p>}
  {api&&ledger.signedIn&&!ready&&!ledger.error&&<p role="status">Chargement du journal partagé…</p>}
  {ready&&<>
   {canWrite&&!folder&&<div className="accounting-controls" role="group" aria-label="Actions comptables">
    <button type="button" onClick={()=>openEntry('misc')}>Ajouter une facture</button>
    <button type="button" onClick={()=>openEntry('income')}>Enregistrer une recette</button>
    <button type="button" onClick={()=>openEntry('bank')}>Déposer un relevé bancaire</button>
   </div>}
   <div className="accounting-controls">
    <label>Exercice (année civile)<select value={exercise} onChange={e=>{setExercise(e.target.value);setNotice('');}}>
     {Array.from({length:200},(_,i)=>2099-i).map(year=><option key={year}>{year}</option>)}
    </select></label>
    <label>Dossier<select value={folder} onChange={e=>chooseFolder(e.target.value)}>
     <option value="">Bilan global</option>
     {[...folders].map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    <button type="button" className="secondary" onClick={ledger.refresh}>Actualiser</button>
   </div>
   {notice&&<p className="note" role="status">{notice}</p>}
   {!statement&&<Summary totals={totals}/>}
   {!folder&&<>
    <div className="accounting-table"><table ref={reportTable}>
     <thead><tr><th>Dossier</th><th>Dépenses</th><th>Recettes</th><th>Résultat</th></tr></thead>
     <tbody>{details.map(row=><tr key={row.key}>
      <th scope="row"><button type="button" className="secondary" onClick={()=>chooseFolder(row.key)}>{row.name}</button></th>
      <td>{euro(row.expenses)}</td><td>{euro(row.revenues)}</td><td>{euro(row.result)}</td>
     </tr>)}</tbody>
    </table></div>
    {unimported.length>0&&<p className="note">{unimported.length} ancienne(s) écriture(s) restent à reprendre dans le journal partagé.</p>}
    <button type="button" className="secondary" onClick={()=>exportReport(exercise,totals,details)}>Exporter le bilan (CSV Excel)</button>
    <button type="button" className="secondary" onClick={()=>printReport(exercise,reportTable.current,totals)}>Imprimer / Enregistrer en PDF</button>
   </>}
   {isEvent&&<div className="accounting-fund">
    <p>Fond de caisse de l’exercice <strong>{fund?euro(fund.amount_cents):'Non renseigné'}</strong></p>
    {canWrite&&<form key={`${folder}/${exercise}/${fund?.amount_cents}`} onSubmit={async e=>{
     e.preventDefault();const values=new FormData(e.currentTarget);
     if(await act(()=>api.setFund(folder,folders.get(folder),exercise,accountingCents(values.get('amount'),{allowZero:true})),
      'Fond de caisse enregistré.'))await ledger.refresh();
    }}><fieldset disabled={busy}>
     <Money label="Fond de caisse (€)" defaultValue={fund?(fund.amount_cents/100).toFixed(2):''}/>
     <button type="submit">Enregistrer le fond</button>
    </fieldset></form>}
   </div>}
   {folder&&canWrite&&<form ref={entryForm} key={`${folder}/${exercise}`} onSubmit={add}>
    <fieldset disabled={busy}><legend>{statement?'Déposer un relevé bancaire':'Ajouter une écriture'}</legend>
     {!statement&&<label>Nature<select value={kind} onChange={e=>setKind(e.target.value)}>
      <option value="expense">Dépense / facture</option><option value="revenue">Recette</option>
      <option value="transfer">Transfert interne</option>
      {isEvent&&<option value="matched">Recette déjà comptée en caisse</option>}
     </select></label>}
     <label>Intitulé<input name="title" maxLength={200} required/></label>
     <label>Date<input name="date" type="date" required min={exercise+'-01-01'} max={exercise+'-12-31'} defaultValue={defaultDate}/></label>
     {!statement&&(kind==='matched'?<label>Vente de caisse à rapprocher<select name="sale" required>
      <option value="">Sélectionner une vente</option>
      {sales.map(row=><option key={row.id} value={row.id}>{row.booked_on} · {row.title} · {euro(row.amount_cents)}</option>)}
     </select></label>:<Money label="Montant (€)"/>)}
     <label>{statement?'Relevé PDF':'Justificatif PDF (facultatif)'}<input name="pdf" type="file" accept={PDF_ACCEPT} required={statement}/></label>
     <button type="submit">{statement?'Déposer le relevé':'Enregistrer l’écriture'}</button>
    </fieldset>
   </form>}
   {folder&&<section aria-label={statement?'Relevés de l’exercice':'Journal du dossier'}>
    <h3>{statement?'Relevés de l’exercice':'Journal du dossier'}</h3>
    {!rows.length&&<p>Aucune écriture pour cet exercice.</p>}
    <ul className="accounting-journal">{rows.map(row=><li key={row.id}>
     <strong>{row.title}</strong>
     <p>{row.booked_on} · {ENTRY_NAMES[row.kind]}{row.kind!=='statement'&&' · '+euro((row.kind==='till_refund'?-1:1)*row.amount_cents)}</p>
     {row.file_name&&<button type="button" className="secondary" disabled={busy} onClick={()=>act(async()=>{
      download(await api.download(row),row.file_name);
     },'Téléchargement du PDF lancé.')}>{row.file_name} ↓</button>}
     {canWrite&&(row.kind==='expense'||row.kind==='pending'||row.file_name)&&<details>
      <summary>{row.file_name?'Reprendre un dépôt interrompu':'Joindre un PDF'}</summary>
      <form onSubmit={e=>attach(e,row)}><fieldset disabled={busy}>
       <label>Justificatif PDF<input name="pdf" type="file" required accept={PDF_ACCEPT}/></label>
       <button type="submit">Déposer le PDF</button>
      </fieldset></form>
     </details>}
     {canWrite&&row.kind==='pending'&&<details><summary>Valider la dépense</summary>
      <form onSubmit={e=>confirmExpense(e,row)}><fieldset disabled={busy}>
       <label>Date réelle<input name="date" type="date" min="1900-01-01" max="2099-12-31" required defaultValue={row.booked_on}/></label>
       <Money label="Montant réel (€)" defaultValue={(row.amount_cents/100).toFixed(2)}/>
       <button type="submit">Valider la dépense</button>
      </fieldset></form>
     </details>}
    </li>)}</ul>
   </section>}
   {canWrite&&unimported.length>0&&<details open={historyOpen} onToggle={e=>setHistoryOpen(e.currentTarget.open)}>
    <summary>Reprendre les anciennes écritures ({unimported.length})</summary>
    {historyOpen&&unimported.map(row=>{
     const parsed=legacyEntry(row),till=['till_sale','till_refund'].includes(parsed.kind);
     return <form key={row.id} onSubmit={e=>importRow(e,row)}><fieldset disabled={busy}>
      <legend>{row.values[0]}</legend>
      <label>Dossier<select name="folder" defaultValue={row.eventId?eventFolder(row.eventId):'misc'} required>
       {[...folders].filter(([key])=>key!=='bank'&&(!(till||parsed.kind==='pending')||key.startsWith('event:')))
        .map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>Date comptable<input name="date" type="date" min="1900-01-01" max="2099-12-31" required defaultValue={parsed.bookedOn}/></label>
      {!till&&<label>Nature<select name="kind" defaultValue={parsed.kind==='unknown'?'':parsed.kind} required>
       <option value="">Sélectionner</option><option value="expense">Dépense</option><option value="revenue">Recette</option>
       <option value="transfer">Transfert interne</option><option value="matched">Recette déjà comptée en caisse</option>
       {parsed.kind==='pending'&&<option value="pending">Dépense provisoire</option>}
      </select></label>}
      {!till&&<Money label="Montant (€)" defaultValue={parsed.cents?(parsed.cents/100).toFixed(2):''}/>}
      {!till&&<label>Vente liée si déjà comptée en caisse<select name="sale">
       <option value="">Aucune</option>
       {entries.filter(entry=>entry.kind==='till_sale'&&!reconciled.has(entry.id)).map(entry=><option key={entry.id} value={entry.id}>
        {folders.get(entry.folder_key)} · {entry.booked_on} · {euro(entry.amount_cents)} · {entry.title}
       </option>)}
      </select></label>}
      <button type="submit">Reprendre dans le journal partagé</button>
     </fieldset></form>;
    })}
   </details>}
  </>}
 </div>;
}
