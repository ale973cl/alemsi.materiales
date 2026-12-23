begin;
-- One immutable paper evidence per already-received unsigned guide. No stock or dispatch changes.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('dispatch-paper-evidence','dispatch-paper-evidence',false,4194304,array['application/pdf']);
create table public.dispatch_paper_evidence(
 dispatch_id uuid primary key references public.dispatches(id) on delete restrict,
 storage_path text not null unique check(storage_path=dispatch_id::text||'/signed.pdf'),
 uploaded_by uuid not null,
 uploaded_at timestamptz not null,
 registered_by uuid not null,
 registered_at timestamptz not null default now(),
 byte_size integer not null check(byte_size between 1 and 4194304),
 content_type text not null check(content_type='application/pdf')
);
alter table public.dispatch_paper_evidence enable row level security;
revoke all on public.dispatch_paper_evidence from public,anon,authenticated;
grant select on public.dispatch_paper_evidence to authenticated;

-- Roles are the same actual roles as direct issuance and delivery; scope stays on existing dispatch RLS.
create function public.can_access_dispatch_paper_v1(p_path text) returns boolean
language sql stable security invoker set search_path to ''
as $$
 select auth.uid() is not null
 and exists(select 1 from public.user_profiles p where p.id=auth.uid() and p.active and p.role in ('Admin Total','Gerencia','Admin','Bodega'))
 and exists(
  select 1 from public.dispatches d where d.id::text||'/signed.pdf'=p_path
   and d.delivered_at is not null and d.recipient_signature is null
   and d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada')
   and 'RECEPCION SIN FIRMA DIGITAL'=any(regexp_split_to_array(coalesce(d.observations,''),'\s*·\s*'))
 );
$$;
revoke all on function public.can_access_dispatch_paper_v1(text) from public,anon;
grant execute on function public.can_access_dispatch_paper_v1(text) to authenticated;
create policy dispatch_paper_read on public.dispatch_paper_evidence for select to authenticated
 using(public.can_access_dispatch_paper_v1(storage_path));
create policy dispatch_paper_storage_select on storage.objects for select to authenticated
 using(bucket_id='dispatch-paper-evidence' and public.can_access_dispatch_paper_v1(name));
create policy dispatch_paper_storage_insert on storage.objects for insert to authenticated
 with check(bucket_id='dispatch-paper-evidence' and owner_id=auth.uid()::text and public.can_access_dispatch_paper_v1(name));
-- No UPDATE/DELETE policies or client write grants: the first original is preserved.

create function public.register_dispatch_paper_evidence_v1(p_dispatch_id uuid) returns boolean
language plpgsql security definer set search_path to ''
as $$
declare u uuid:=auth.uid(); p text:=p_dispatch_id::text||'/signed.pdf'; obj record; bytes integer; inserted integer;
begin
 if u is null or not public.can_access_dispatch_paper_v1(p) then
  raise exception 'No autorizado o guía no elegible para respaldo en papel' using errcode='42501';
 end if;
 select owner_id,created_at,metadata into obj from storage.objects
 where bucket_id='dispatch-paper-evidence' and name=p;
 if not found or obj.owner_id is null or obj.owner_id !~ '^[0-9a-fA-F-]{36}$'
  or obj.created_at is null or coalesce(obj.metadata->>'mimetype','')<>'application/pdf'
  or coalesce(obj.metadata->>'size','') !~ '^[0-9]{1,7}$' then
  raise exception 'Falta un PDF almacenado y verificable';
 end if;
 bytes:=(obj.metadata->>'size')::integer;
 if bytes<1 or bytes>4194304 then raise exception 'Tamaño de PDF inválido';end if;
 insert into public.dispatch_paper_evidence(dispatch_id,storage_path,uploaded_by,uploaded_at,registered_by,byte_size,content_type)
 values(p_dispatch_id,p,obj.owner_id::uuid,obj.created_at,u,bytes,'application/pdf')
 on conflict(dispatch_id) do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return false;end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data)
 values(u,'Despachos','Adjuntó respaldo firmado en papel','dispatches',p_dispatch_id,
 jsonb_build_object('storage_path',p,'uploaded_by',obj.owner_id,'uploaded_at',obj.created_at,'size',bytes,'content_type','application/pdf'));
 return true;
end;
$$;
revoke all on function public.register_dispatch_paper_evidence_v1(uuid) from public,anon;
grant execute on function public.register_dispatch_paper_evidence_v1(uuid) to authenticated;
commit;
