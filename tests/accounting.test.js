import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {accountingCents,accountingFolders,entryTotals,exerciseReport,legacyEntry,sharedTillRecords,unimportedEntries} from '../src/lib/accounting.js';
import {validateAccountingPdf} from '../src/lib/accountingApi.js';
import {listTillSales} from '../src/lib/tillSales.js';

const row=(kind,amount_cents,folder_key='event:halloween',booked_on='2026-10-31')=>({kind,amount_cents,folder_key,booked_on});

test('bilan en centimes, exercices et catégories, sans recompter caisse rapprochée, fonds ou transferts',()=>{
 const entries=[row('revenue',1050),row('till_sale',2000),row('till_sale',400),row('matched',2000),
  row('till_refund',400),row('expense',70,'bank-fees'),row('transfer',1000),row('statement',0,'bank'),
  row('pending',300),row('expense',120,'investment','2025-03-23')];
 const report=exerciseReport(entries,2026);
 assert.deepEqual(report.totals,{expenses:70,revenues:3050,result:2980,pending:300});
 assert.deepEqual(entryTotals(report.byFolder.get('event:halloween')),{expenses:0,revenues:3050,result:3050,pending:300});
 assert.deepEqual(exerciseReport(entries,'2025').totals,{expenses:120,revenues:0,result:-120,pending:0});
 assert.equal(accountingCents('1 234,05 €'),123405);
 assert.equal(accountingCents('0',{allowZero:true}),0);
 for(const bad of ['','0','1,002','-2','1e3','1000000,01'])assert.throws(()=>accountingCents(bad));
});

test('une annulation appartient à la date de sa comptabilisation',()=>{
 const entries=[row('till_sale',900),row('till_refund',900,'event:halloween','2027-01-03')];
 assert.equal(exerciseReport(entries,2026).totals.revenues,900);
 assert.equal(exerciseReport(entries,2027).totals.revenues,-900);
});

test('reprise idempotente et projection dans l’historique de caisse existant',()=>{
 const sale={id:'legacy',eventId:'halloween',values:['Vente caisse · 31/10/2026 19:50 · Crêpe × 2','9.00','Recette · Espèces']};
 const cancel={id:'cancel',values:['Annulation caisse · legacy · 31/10/2026','-9.00','Correction · Recette']};
 assert.deepEqual(legacyEntry(sale),{kind:'till_sale',bookedOn:'2026-10-31',payment:'Espèces',original:undefined,cents:900});
 assert.equal(legacyEntry(cancel).original,'legacy');
 const entries=[{...row('till_sale',900),id:'s',source_id:'legacy',title:sale.values[0],payment:'Espèces'},
  {...row('till_refund',900),id:'c',related_id:'s'}];
 assert.deepEqual(unimportedEntries([sale,cancel,sale],entries),[cancel]);
 assert.equal(listTillSales(sharedTillRecords(entries),'halloween')[0].cancelled,true);
});

test('seuls les fichiers PDF nommés, signés et dans la taille autorisée sont acceptés par le client',async()=>{
 assert.equal(await validateAccountingPdf(new File(['%PDF-1.7'],'juin.pdf')),'juin.pdf');
 await assert.rejects(validateAccountingPdf(new File(['pas un pdf'],'juin.pdf')),/PDF valide/);
 await assert.rejects(validateAccountingPdf(new File(['%PDF-1.7'],'juin.txt')),/PDF valide/);
 await assert.rejects(validateAccountingPdf({size:21*1024*1024,name:'grand.pdf'}),/20 Mo/);
});

test('un fonds seul rend visible une manifestation créée sur un autre appareil',()=>{
 const funds=[{folder_key:'event:autre',folder_name:'Fête du village',amount_cents:1200,exercise:2026}];
 assert.equal(accountingFolders([],[],funds).get('event:autre'),'Fête du village');
});
