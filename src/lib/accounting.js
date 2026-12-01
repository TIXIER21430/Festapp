import {financeKind,parseFinanceCents} from './eventEditions.js';

export const ACCOUNTING_FOLDERS={
 consumables:'Consommables',misc:'Divers',income:'Entrées d’argent',
 'bank-fees':'Frais bancaires',investment:'Investissement',bank:'Relevés bancaires'
};
export const ENTRY_NAMES={
 expense:'Dépense',revenue:'Recette',transfer:'Transfert interne',statement:'Relevé bancaire',
 till_sale:'Vente caisse',till_refund:'Annulation caisse',matched:'Recette rapprochée de la caisse',
 pending:'Dépense provisoire'
};

export const eventFolder=id=>`event:${id}`;
export const parisDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());

export function accountingFolders(events,entries=[],funds=[]){
 const folders=new Map(Object.entries(ACCOUNTING_FOLDERS));
 for(const row of funds)folders.set(row.folder_key,row.folder_name);
 for(const row of entries)if(row.folder_key.startsWith('event:'))folders.set(row.folder_key,row.folder_name);
 for(const event of events)if(event?.id&&event.values?.[0])folders.set(eventFolder(event.id),event.values[0]);
 return folders;
}

export function accountingCents(value,{allowZero=false}={}){
 const cents=parseFinanceCents(value);
 if(cents===null||cents<(allowZero?0:1)||cents>100_000_000)throw new Error('Saisis un montant en euros avec deux décimales au maximum.');
 return cents;
}

export function entryTotals(entries){
 let expenses=0,revenues=0,pending=0;
 for(const row of entries){
  if(row.kind==='expense')expenses+=row.amount_cents;
  if(row.kind==='revenue'||row.kind==='till_sale')revenues+=row.amount_cents;
  if(row.kind==='till_refund')revenues-=row.amount_cents;
  if(row.kind==='pending')pending+=row.amount_cents;
 }
 return {expenses,revenues,result:revenues-expenses,pending};
}

export function exerciseReport(entries,year){
 const rows=entries.filter(row=>row.booked_on.slice(0,4)===String(year));
 const byFolder=new Map();
 for(const row of rows){
  if(!byFolder.has(row.folder_key))byFolder.set(row.folder_key,[]);
  byFolder.get(row.folder_key).push(row);
 }
 return {rows,totals:entryTotals(rows),byFolder};
}

export function unimportedEntries(legacy,rows){
 const imported=new Set(rows.map(row=>row.source_id));
 return [...new Map(legacy.filter(row=>row?.id&&row.values?.[0]).map(row=>[row.id,row])).values()]
  .filter(row=>!imported.has(row.id));
}

export function legacyEntry(row){
 const [title,amount,nature]=row.values;
 const date=title.match(/(?:^Vente caisse · |^Annulation caisse · [^ ]+ · )(\d{2})\/(\d{2})\/(\d{4})/);
 const bookedOn=date?`${date[3]}-${date[2]}-${date[1]}`:'';
 const payment=nature?.split(' · ')[1];
 const original=title.match(/^Annulation caisse · ([^ ]+) · /)?.[1];
 let kind=financeKind(row);
 if(title.startsWith('Vente caisse · ')&&['Espèces','Carte (paiement externe)'].includes(payment))kind='till_sale';
 if(original)kind='till_refund';
 if(/provisoir|facture en attente/i.test(nature))kind='pending';
 const cents=parseFinanceCents(amount);
 return {kind,bookedOn,payment,original,cents:cents===null?null:Math.abs(cents)};
}

// Preserve the shape expected by the existing till history and event report.
export function sharedTillRecords(entries){
 return entries.filter(row=>['till_sale','till_refund'].includes(row.kind)).map(row=>{
  const [year,month,day]=row.booked_on.split('-');
  const label=row.kind==='till_sale'?row.title:`Annulation caisse · ${row.related_id} · ${day}/${month}/${year}`;
  return {id:row.id,eventId:row.folder_key.slice(6),values:[
   label,((row.kind==='till_refund'?-1:1)*row.amount_cents/100).toFixed(2),
   row.kind==='till_sale'?`Recette · ${row.payment}`:'Correction · Recette'
  ]};
 });
}

export function sharedEventFinance(entries){
 return [...sharedTillRecords(entries),...entries.filter(row=>row.folder_key.startsWith('event:')
  &&['expense','revenue','pending'].includes(row.kind)).map(row=>({
   id:row.id,eventId:row.folder_key.slice(6),values:[row.title,(row.amount_cents/100).toFixed(2),
    row.kind==='pending'?'Dépense · Facture en attente (provisoire)':ENTRY_NAMES[row.kind]]
  }))];
}
