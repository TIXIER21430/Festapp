export const PDF_BUCKET='festapp-accounting-pdfs';
const PAGE_SIZE=500;

function checked({data,error}){
 if(error)throw error;
 return data;
}

async function entriesForSpace(client,spaceId){
 const rows=[];
 let lastId;
 for(;;){
  let query=client.from('festapp_accounting_entries').select('*').eq('space_id',spaceId)
   .order('id').limit(PAGE_SIZE);
  if(lastId)query=query.gt('id',lastId);
  const page=checked(await query);
  rows.push(...page);
  if(page.length<PAGE_SIZE)return rows;
  lastId=page.at(-1).id;
 }
}

export function accountingApi(client,spaceId){
 const bucket=client.storage.from(PDF_BUCKET);
 const objectPath=id=>`${spaceId}/${id}.pdf`;
 const find=id=>client.from('festapp_accounting_entries').select('*').eq('space_id',spaceId).eq('id',id).maybeSingle();

 return {
  async read(userId){
   const member=checked(await client.from('festapp_members').select('role')
    .eq('space_id',spaceId).eq('user_id',userId).maybeSingle());
   if(!member)throw Object.assign(new Error('Ce compte n’a pas accès à l’espace du comité.'),{code:'MEMBERSHIP_REQUIRED'});
   const [entries,funds,snapshot]=await Promise.all([
    entriesForSpace(client,spaceId),
    client.from('festapp_accounting_funds').select('*').eq('space_id',spaceId).then(checked),
    client.from('festapp_snapshots').select('payload').eq('space_id',spaceId).maybeSingle().then(checked)
   ]);
   return {entries,funds,events:snapshot?.payload?.data?.events||[],
    legacy:snapshot?.payload?.data?.finance||[],canWrite:['admin','editor'].includes(member.role)};
  },
  async insert(entry){
   const row={...entry,space_id:spaceId};
   try{
    return checked(await client.from('festapp_accounting_entries').insert(row).select().single());
   }catch(error){
    const previous=await find(row.id);
    // A retry can follow a committed request whose response was lost.
    if(!previous.error&&previous.data&&Object.entries(row).every(([key,value])=>previous.data[key]===value)){
     return previous.data;
    }
    throw error;
   }
  },
  async confirmExpense(row,bookedOn,cents){
   const result=checked(await client.from('festapp_accounting_entries')
    .update({kind:'expense',amount_cents:cents,booked_on:bookedOn})
    .eq('space_id',spaceId).eq('id',row.id).eq('kind','pending').select('id').maybeSingle());
   if(!result)throw new Error('Cette dépense a déjà été validée. Actualise le journal.');
  },
  async setFund(folder,name,exercise,cents){
   checked(await client.rpc('festapp_set_accounting_fund',{
    p_space:spaceId,p_folder:folder,p_name:name,p_exercise:Number(exercise),p_amount:cents
   }));
  },
  async attach(row,file){
   const filename=await validateAccountingPdf(file);
   if(row.file_name&&row.file_name!==filename)throw new Error(`Choisis le PDF « ${row.file_name} » pour reprendre le dépôt.`);
   if(!row.file_name){
    const updated=checked(await client.from('festapp_accounting_entries').update({file_name:filename})
     .eq('space_id',spaceId).eq('id',row.id).is('file_name',null).select('file_name').maybeSingle());
    if(!updated&&(checked(await find(row.id)))?.file_name!==filename){
     throw new Error('Un autre justificatif a été associé à cette écriture.');
    }
   }
   checked(await bucket.upload(objectPath(row.id),file,{contentType:'application/pdf',upsert:false}));
  },
  async download(row){
   return checked(await bucket.download(objectPath(row.id)));
  }
 };
}

export async function validateAccountingPdf(file){
 if(!file?.size||file.size>20*1024*1024||!file.name?.toLowerCase().endsWith('.pdf')
  ||file.name.trim().length>255||await file.slice(0,5).text()!=='%PDF-'){
  throw new Error('Choisis un PDF valide de 20 Mo maximum (nom de 255 caractères maximum).');
 }
 return file.name.trim();
}

export function accountingFailure(error){
 if(error?.code==='23505')return 'Cette écriture, annulation ou reprise existe déjà. Actualise le journal.';
 if(error?.code==='23503')return 'La vente liée est absente ou son montant ou son dossier ne correspond pas.';
 if(error?.code==='42501')return 'Ce compte ne peut pas effectuer cette opération.';
 if(error?.code==='PGRST205'||error?.code==='42P01')return 'Le module comptabilité doit être installé dans Supabase.';
 return error?.message||'La comptabilité est indisponible. Réessaie après avoir vérifié la connexion.';
}
