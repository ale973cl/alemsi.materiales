begin;
create schema alem_rbac_drafts;
revoke all on schema alem_rbac_drafts from public,anon,authenticated;
create table alem_rbac_drafts.catalog(code text primary key,manager_configurable boolean not null,installation_scopable boolean not null);
create table alem_rbac_drafts.profiles(id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 100),version integer not null default 1 check(version>0),created_by uuid not null,manager_editable boolean not null,created_at timestamptz not null default clock_timestamp(),archived_at timestamptz);
create unique index rbac_draft_name_active on alem_rbac_drafts.profiles(lower(name)) where archived_at is null;
create table alem_rbac_drafts.grants(profile_id uuid not null references alem_rbac_drafts.profiles(id),code text not null references alem_rbac_drafts.catalog(code),scope text not null check(scope in ('all','assigned')),primary key(profile_id,code));
create table alem_rbac_drafts.audit(id uuid primary key default gen_random_uuid(),profile_id uuid not null references alem_rbac_drafts.profiles(id),actor_id uuid not null,actor_role text not null,action text not null check(action in ('create','edit','archive')),old_data jsonb,new_data jsonb not null,occurred_at timestamptz not null default clock_timestamp());
alter table alem_rbac_drafts.catalog enable row level security;
alter table alem_rbac_drafts.profiles enable row level security;
alter table alem_rbac_drafts.grants enable row level security;
alter table alem_rbac_drafts.audit enable row level security;
revoke all on all tables in schema alem_rbac_drafts from public,anon,authenticated;
insert into alem_rbac_drafts.catalog values
('clients:consultar',true,true),
('clients:crear',true,true),
('clients:administrar',true,true),
('materials:consultar',true,false),
('materials:crear',true,false),
('materials:administrar',true,false),
('suppliers:consultar',true,false),
('suppliers:crear',true,false),
('suppliers:administrar',true,false),
('directory:consultar',true,true),
('directory:administrar',true,true),
('campaigns:consultar',true,true),
('campaigns:crear',true,true),
('campaigns:administrar',true,true),
('campaigns:cerrar',true,true),
('surveys:consultar',true,true),
('surveys:crear',true,true),
('surveys:administrar',true,true),
('surveys:confirmar',true,true),
('supply:consultar',true,true),
('supply:crear',true,true),
('supply:administrar',true,true),
('purchasing:consultar',true,false),
('purchasing:crear',true,false),
('purchasing:administrar',true,false),
('purchasing:autorizar',true,false),
('receipts:consultar',true,false),
('receipts:crear',true,false),
('receipts:administrar',true,false),
('receipts:confirmar',true,false),
('warehouse:consultar',true,false),
('warehouse:crear',true,false),
('warehouse:administrar',true,false),
('warehouse:confirmar',true,false),
('warehouse:autorizar',true,false),
('preparation:consultar',true,true),
('preparation:crear',true,true),
('preparation:confirmar',true,true),
('deliveries:consultar',true,true),
('deliveries:crear',true,true),
('deliveries:administrar',true,true),
('deliveries:confirmar',true,true),
('extraordinary:consultar',true,true),
('extraordinary:crear',true,true),
('extraordinary:autorizar',true,true),
('extraordinary:confirmar',true,true),
('costs:consultar',true,false),
('costs:administrar',true,false),
('payable:consultar',true,false),
('payable:administrar',true,false),
('payable:confirmar',true,false),
('users:consultar',false,false),
('users:crear',false,false),
('users:administrar',false,false),
('document_config:consultar',false,false),
('document_config:administrar',false,false),
('support:consultar',false,false),
('support:administrar',false,false),
('service:consultar',false,false),
('service:administrar',false,false);
create function public.save_permission_profile_draft_v1(p_action text,p_profile_id uuid,p_expected_version integer,p_name text,p_grants jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare u uuid:=auth.uid(); actor text; row_before alem_rbac_drafts.profiles%rowtype; row_after alem_rbac_drafts.profiles%rowtype; old_doc jsonb; new_doc jsonb; normalized_name text;
begin
 select role::text into actor from public.user_profiles where id=u and active for share;
 if actor is null or actor not in ('Admin Total','Gerencia') then raise exception using errcode='42501',message='Sin permiso para administrar borradores'; end if;
 if p_action is null or p_action not in ('create','edit','archive') then raise exception using errcode='22023',message='Acción inválida'; end if;
 if p_action<>'create' then
  select * into row_before from alem_rbac_drafts.profiles where id=p_profile_id for update;
  if not found or row_before.archived_at is not null then raise exception using errcode='22023',message='Borrador vigente no encontrado'; end if;
  if actor='Gerencia' and not row_before.manager_editable then raise exception using errcode='42501',message='Perfil protegido'; end if;
  if p_expected_version is distinct from row_before.version then raise exception using errcode='40001',message='El borrador cambió, vuelve a cargar'; end if;
  select to_jsonb(row_before)||jsonb_build_object('grants',coalesce(jsonb_agg(jsonb_build_object('code',code,'scope',scope) order by code),'[]'::jsonb)) into old_doc from alem_rbac_drafts.grants where profile_id=p_profile_id;
 elsif p_profile_id is not null or p_expected_version is not null then raise exception using errcode='22023',message='La creación no acepta identificador ni versión previos'; end if;
 if p_action='archive' then
  update alem_rbac_drafts.profiles set archived_at=clock_timestamp(),version=version+1 where id=p_profile_id returning * into row_after;
 else
  normalized_name:=trim(regexp_replace(p_name,'[[:space:]]+',' ','g'));
  if normalized_name is null or length(normalized_name) not between 1 and 100 or lower(normalized_name) in ('admin total','gerencia','service_role','servicio técnico') then raise exception using errcode='22023',message='Nombre de borrador inválido o reservado'; end if;
  if jsonb_typeof(p_grants) is distinct from 'array' then raise exception using errcode='22023',message='Los permisos deben ser una lista'; end if;
  if jsonb_array_length(p_grants)>60 or exists(select from jsonb_array_elements(p_grants) x(j) left join alem_rbac_drafts.catalog c on c.code=x.j->>'code' where jsonb_typeof(x.j)<>'object' or c.code is null or x.j->>'scope' is null or x.j->>'scope' not in ('assigned','all') or (x.j->>'scope'='assigned' and not c.installation_scopable)) or exists(select from jsonb_array_elements(p_grants) x(j) group by x.j->>'code' having count(*)>1) then raise exception using errcode='22023',message='Permiso o alcance inválido o repetido'; end if;
  if actor='Gerencia' and exists(select from jsonb_array_elements(p_grants) x(j) join alem_rbac_drafts.catalog c on c.code=x.j->>'code' where not c.manager_configurable) then raise exception using errcode='42501',message='Gerencia no configura permisos técnicos ni de administración de usuarios'; end if;
  if p_action='create' then
   insert into alem_rbac_drafts.profiles(name,created_by,manager_editable) values(normalized_name,u,actor='Gerencia') returning * into row_after;
  else
   update alem_rbac_drafts.profiles set name=normalized_name,version=version+1,manager_editable=manager_editable and not exists(select from jsonb_array_elements(p_grants) x(j) join alem_rbac_drafts.catalog c on c.code=x.j->>'code' where not c.manager_configurable) where id=p_profile_id returning * into row_after;
   delete from alem_rbac_drafts.grants where profile_id=p_profile_id;
  end if;
  insert into alem_rbac_drafts.grants(profile_id,code,scope) select row_after.id,j->>'code',j->>'scope' from jsonb_array_elements(p_grants) x(j);
 end if;
 select to_jsonb(row_after)||jsonb_build_object('grants',coalesce(jsonb_agg(jsonb_build_object('code',code,'scope',scope) order by code),'[]'::jsonb),'effective',false) into new_doc from alem_rbac_drafts.grants where profile_id=row_after.id;
 insert into alem_rbac_drafts.audit(profile_id,actor_id,actor_role,action,old_data,new_data) values(row_after.id,u,actor,p_action,old_doc,new_doc);
 return new_doc;
end $$;
revoke all on function public.save_permission_profile_draft_v1(text,uuid,integer,text,jsonb) from PUBLIC,anon,authenticated;
grant execute on function public.save_permission_profile_draft_v1(text,uuid,integer,text,jsonb) to authenticated;
create function public.list_permission_profile_drafts_v1() returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare actor text;
begin
 select role::text into actor from public.user_profiles where id=auth.uid() and active;
 if actor is null or actor not in ('Admin Total','Gerencia') then raise exception using errcode='42501',message='Sin permiso para consultar borradores';end if;
 return jsonb_build_object('catalog',(select coalesce(jsonb_agg(to_jsonb(c) order by c.code),'[]'::jsonb) from alem_rbac_drafts.catalog c where actor='Admin Total' or c.manager_configurable),'profiles',(select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('effective',false,'grants',(select coalesce(jsonb_agg(jsonb_build_object('code',g.code,'scope',g.scope) order by g.code),'[]'::jsonb) from alem_rbac_drafts.grants g where g.profile_id=p.id)) order by p.name),'[]'::jsonb) from alem_rbac_drafts.profiles p where p.archived_at is null and (actor='Admin Total' or p.manager_editable)));
end $$;
revoke all on function public.list_permission_profile_drafts_v1() from public,anon,authenticated;
grant execute on function public.list_permission_profile_drafts_v1() to authenticated;
commit;
