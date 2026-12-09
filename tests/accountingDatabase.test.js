import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const migration=readFileSync(new URL('../supabase/migrations/20261201160824_accounting_33.sql',import.meta.url),'utf8');
const space='11111111-1111-1111-1111-111111111111', other='22222222-2222-2222-2222-222222222222';
const editor='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', viewer='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const outsider='cccccccc-cccc-cccc-cccc-cccccccccccc', admin='dddddddd-dddd-dddd-dddd-dddddddddddd';
const sale='10000000-0000-0000-0000-000000000001', invoice='10000000-0000-0000-0000-000000000002';
const refund='10000000-0000-0000-0000-000000000003', duplicate='10000000-0000-0000-0000-000000000004';
const statement='10000000-0000-0000-0000-000000000005', pending='10000000-0000-0000-0000-000000000006';

test('migration PostgreSQL : isolation, rôles, exercice, rapprochements et accès aux PDF',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await db.exec(`
  create role anon;
  create role authenticated;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$
   select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
  $$;
  grant usage on schema auth to authenticated;
  create table festapp_spaces(id uuid primary key);
  create table festapp_members(space_id uuid,user_id uuid,role text,primary key(space_id,user_id));
  create table festapp_snapshots(space_id uuid primary key,payload jsonb);
  alter table festapp_members enable row level security;
  grant select on festapp_members to authenticated;
  create policy own_member on festapp_members for select to authenticated using (user_id=auth.uid());
  create schema storage;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text references storage.buckets(id),name text,primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon,authenticated;
  grant select,insert,update,delete on storage.objects to anon,authenticated;
  insert into festapp_spaces values ('${space}'),('${other}');
  insert into festapp_members values ('${space}','${editor}','editor'),('${space}','${viewer}','viewer'),
   ('${space}','${admin}','admin'),('${other}','${outsider}','admin');
  insert into festapp_snapshots values ('${space}','{"historique":"conservé"}');
 `);
 await db.exec(migration);
 const run=sql=>db.query(sql);
 async function login(user,role='authenticated'){
  await db.exec(`reset role; set request.jwt.claim.sub = '${user}'; set role ${role}`);
 }
 const entry=(id,kind,amount,{folder='event:halloween',target=null,filename=null,source=null,spaceId=space}={})=>
  db.query(`insert into festapp_accounting_entries (space_id,id,folder_key,folder_name,booked_on,
   title,kind,amount_cents,payment,related_id,file_name,source_id) values ($1,$2,$3,'Halloween','2026-10-31',
   'Écriture',$4,$5,$6,$7,$8,$9)`,[spaceId,id,folder,kind,amount,kind==='till_sale'?'Espèces':null,target,filename,source]);
 const object=(key,spaceId=space)=>db.query("insert into storage.objects values ('festapp-accounting-pdfs',$1)",[`${spaceId}/${key}.pdf`]);
 const ownEntries="select id,kind,amount_cents from festapp_accounting_entries order by id";
 const pdfs="select name from storage.objects";
 const fund=cents=>run(`select festapp_set_accounting_fund('${space}','event:halloween','Halloween',2026,${cents})`);
 const attach=(id,name)=>db.query("update festapp_accounting_entries set file_name=$2 where id=$1",[id,name]);

 await login(editor);
 await entry(sale,'till_sale',1599,{source:'ancienne-vente'});
 await assert.rejects(entry(invoice,'expense',100,{source:'ancienne-vente'}),{code:'23505'});
 await entry(invoice,'expense',1200);
 await assert.rejects(object(invoice),{code:'42501'});
 await attach(invoice,'facture.pdf');
 await object(invoice);
 await assert.rejects(attach(invoice,'remplacement.pdf'),{code:'42501'});
 assert.equal((await run("update storage.objects set name='autre.pdf'")).affectedRows,0);
 await assert.rejects(entry(refund,'till_refund',1598,{target:sale}),{code:'23503'});
 await assert.rejects(entry(refund,'till_refund',1599,{target:sale,folder:'event:autre'}),{code:'23503'});
 await entry(refund,'till_refund',1599,{target:sale});
 await assert.rejects(entry(duplicate,'till_refund',1599,{target:sale}),{code:'23505'});
 await entry(duplicate,'matched',1599,{target:sale});
 await assert.rejects(entry(statement,'statement',0,{folder:'bank'}),{code:'23514'});
 await entry(statement,'statement',0,{folder:'bank',filename:'octobre.pdf'});
 await object(statement);
 await entry(pending,'pending',1000);
 await run(`update festapp_accounting_entries set kind='expense',amount_cents=1100 where id='${pending}'`);
 await assert.rejects(run(`update festapp_accounting_entries set amount_cents=900 where id='${pending}'`),{code:'42501'});
 await fund(2000);await fund(3000);
 assert.deepEqual((await run('select folder_name,amount_cents from festapp_accounting_funds')).rows,
  [{folder_name:'Halloween',amount_cents:3000}]);

 await login(viewer);
 assert.equal((await run(ownEntries)).rows.length,6);
 assert.equal((await run(pdfs)).rows.length,2);
 await assert.rejects(entry(crypto.randomUUID(),'expense',100),{code:'42501'});
 await assert.rejects(object(sale),{code:'42501'});
 await assert.rejects(fund(100),{code:'42501'});

 await login(admin);
 assert.equal((await run(pdfs)).rows.length,2);
 await fund(4000);
 await login(outsider);
 assert.deepEqual((await run(ownEntries)).rows,[]);
 assert.deepEqual((await run(pdfs)).rows,[]);
 await assert.rejects(entry(crypto.randomUUID(),'expense',100),{code:'42501'});
 await assert.rejects(object(invoice,other),{code:'42501'});
 await assert.rejects(fund(100),{code:'42501'});

 await login('','anon');
 await assert.rejects(run(ownEntries),{code:'42501'});
 assert.deepEqual((await run(pdfs)).rows,[]);
 await db.exec('reset role');
 assert.deepEqual((await run('select public,file_size_limit,allowed_mime_types from storage.buckets')).rows,
  [{public:false,file_size_limit:20971520,allowed_mime_types:['application/pdf']}]);
 assert.deepEqual((await run('select payload from festapp_snapshots')).rows,[{payload:{historique:'conservé'}}]);
 assert.equal((await run('select count(*)::int as n from festapp_members')).rows[0].n,4);
});
