import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
const migration=readFileSync(new URL("../supabase/migrations/20261222085000_installation_responsible_contact.sql",import.meta.url),"utf8");
const profilesMigration=readFileSync(new URL("../supabase/migrations/20261222093000_installation_contacts_active_profiles.sql",import.meta.url),"utf8");
test("Responsable de instalación: supervisora asignada, auditoría y sin cambiar receptor ni datos ajenos",async()=>{
 const db=new PGlite();
 const supervisor="00000000-0000-4000-8000-000000000001",manager="00000000-0000-4000-8000-000000000002",other="00000000-0000-4000-8000-000000000003",site="00000000-0000-4000-8000-000000000011",site2="00000000-0000-4000-8000-000000000012";
 try{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.user_profiles (id uuid primary key,role text,active boolean,full_name text,email text);
 create table public.installations (id uuid primary key,active boolean,base_data jsonb,name text,delivery_contact_name text,updated_at timestamptz);
 create table public.activity_log(actor_id uuid,actor_name text,module text,action text,entity_table text,entity_id uuid,old_data jsonb,new_data jsonb);
 create function public.has_installation_access(uuid) returns boolean language sql stable as $body$select $1='${site}'::uuid$body$;
 create function public.is_app_manager() returns boolean language sql stable as $body$select exists(select 1 from public.user_profiles where id=auth.uid() and active and role in ('Admin','Admin Total','Gerencia'))$body$;
 create function public.is_management_role() returns boolean language sql stable as $body$select public.is_app_manager()$body$;
 create table public.user_installation_access(user_id uuid,installation_id uuid,active boolean);
 insert into public.user_profiles values ('${supervisor}','Supervisora',true,'Supervisor',null),('${manager}','Gerencia',true,'Gerencia',null),('${other}','Finanzas',true,'Finanzas',null);
 insert into public.installations values ('${site}',true,'{"existing":"preservar"}','Instalación','Receptor original',null),('${site2}',true,'{}','Instalación 2',null,null);
 `);
 await db.exec(migration);
 const identity=async id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
 const write=async(id,p)=>db.query("select public.update_installation_responsible_contact($1::uuid,$2::jsonb)",[id,JSON.stringify(p)]);
 await identity(supervisor);await write(site,{name:"Responsable",rut:"1-9",phone:"123",email:"contacto@example.test",delivery_contact_name:"IGNORAR"});
 let {rows}=await db.query("select base_data,name,delivery_contact_name from installations where id=$1",[site]);assert.equal(rows[0].base_data.existing,"preservar");assert.equal(rows[0].base_data.responsible_contact.name,"Responsable");assert.equal(rows[0].delivery_contact_name,"Receptor original");assert.equal(rows[0].name,"Instalación");
 await assert.rejects(write(site2,{name:"No autorizado"}),/fuera de tu acceso/);
 await identity(other);await assert.rejects(write(site,{name:"No autorizado"}),/No autorizado/);
 await identity(manager);await write(site2,{name:"Contacto gerencia"});
 const audit=await db.query("select count(*)::int as count from activity_log");assert.equal(audit.rows[0].count,2);
 await db.exec(profilesMigration);
 await identity(other);await write(site2,{name:"Contacto actualizado por Finanzas"});
 await identity(supervisor);await assert.rejects(write(site2,{name:"Sin acceso"}),/fuera de tu acceso/);
 await identity("00000000-0000-4000-8000-000000000099");await assert.rejects(write(site,{name:"Perfil inexistente"}),/No autorizado/);
 assert.equal((await db.query("select count(*)::int as count from activity_log")).rows[0].count,3);

 const permissions=await db.query("select has_function_privilege('anon','public.update_installation_responsible_contact(uuid,jsonb)','EXECUTE') as anon");assert.equal(permissions.rows[0].anon,false);
 }finally{await db.close();}
});

test("directorio y ficha enlazan por identidad real de cliente e instalación",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const loader=read("src/lib/installation-directory.ts"),dir=read("src/components/modules/InstallationContacts.tsx"),client=read("src/components/modules/ClientsMasterView.tsx"),masters=read("src/components/modules/MastersModule.tsx"),contract=read("src/components/modules/ClientInstallationsModule.tsx"),actions=read("src/app/installation-actions.ts"),importer=read("src/app/client-unified-import-actions.ts");
 assert.match(loader,/responsible_contact:base_data->responsible_contact/);
 assert.match(loader,/contracts!inner\(id,name,active,clients!inner\(id,legal_name,active\)\)/);
 assert.match(client,/directoryHref\(selected.id\)/);
 assert.match(masters,/setTab\("clients"\)/);
 assert.match(dir,/clientHref\(selected.clientId\)/);
 assert.match(dir,/missingResponsibleFields\(r.contact\)/);
 assert.match(contract,/directoryHref\(owner!.id,item.id\)/);
 assert.match(actions,/update_installation_responsible_contact/);
 assert.match(importer,/installationResponsibleFields\(form\(\{responsible_name/);
 assert.match(importer,/installationContactReview\(plan,existing,rows,existingReview\)/);
});

test("el directorio es una consulta secundaria después del flujo operativo",()=>{
 const source=readFileSync(new URL("../src/components/OperationalApp.tsx",import.meta.url),"utf8");
 const nav=source.slice(source.indexOf('aria-label="Navegación principal"'),source.indexOf("</aside>"));
 assert.ok(nav.indexOf("mainNav.map")>=0&&nav.indexOf("mainNav.map")<nav.indexOf("Directorio de instalaciones"));
 assert.match(nav,/CONSULTAS/);
});
