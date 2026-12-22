-- Contacto editable por perfiles activos, con el mismo conjunto de instalaciones que las políticas SELECT.
begin;
create or replace function public.update_installation_responsible_contact(p_installation_id uuid,p_contact jsonb)
returns void
language plpgsql security definer set search_path=public,pg_temp
as $$
declare
 actor public.user_profiles%rowtype;
 before_data jsonb;
 clean_contact jsonb;
begin
 select * into actor from public.user_profiles where id=auth.uid() and active;
 if not found then
  raise exception 'No autorizado' using errcode='42501';
 end if;
 if not coalesce((coalesce(public.has_installation_access(p_installation_id),false)
  or coalesce(public.is_app_manager(),false)
  or coalesce(public.is_management_role(),false)
  or actor.role in ('Finanzas','Bodega')
  or exists(select 1 from public.user_installation_access ua where ua.user_id=actor.id and ua.installation_id=p_installation_id and ua.active)),false) then
  raise exception 'Instalación fuera de tu acceso' using errcode='42501';
 end if;
 if p_contact is null or jsonb_typeof(p_contact)<>'object' then raise exception 'Contacto inválido'; end if;
 clean_contact:=jsonb_build_object(
  'name',nullif(btrim(coalesce(p_contact->>'name','')),''),
  'rut',nullif(btrim(coalesce(p_contact->>'rut','')),''),
  'phone',nullif(btrim(coalesce(p_contact->>'phone','')),''),
  'email',nullif(btrim(coalesce(p_contact->>'email','')),'')
 );
 if char_length(coalesce(clean_contact->>'name',''))>160
 or char_length(coalesce(clean_contact->>'rut',''))>30
 or char_length(coalesce(clean_contact->>'phone',''))>50
 or char_length(coalesce(clean_contact->>'email',''))>254 then raise exception 'Contacto excede la longitud permitida'; end if;
 if clean_contact->>'email' is not null and (clean_contact->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Correo inválido'; end if;
 select base_data into before_data from public.installations where id=p_installation_id and active for update;
 if not found then raise exception 'Instalación no disponible'; end if;
 if coalesce(jsonb_typeof(before_data),'')<>'object' then raise exception 'Los datos de instalación requieren revisión'; end if;
 update public.installations set base_data=jsonb_set(base_data,'{responsible_contact}',clean_contact,true),
   updated_at=now() where id=p_installation_id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,old_data,new_data)
 values(actor.id,coalesce(actor.full_name,actor.email),'Clientes e instalaciones','Actualizar responsable de instalación','installations',p_installation_id,
        jsonb_build_object('responsible_contact',before_data->'responsible_contact'),
        jsonb_build_object('responsible_contact',clean_contact));
end $$;
revoke all on function public.update_installation_responsible_contact(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.update_installation_responsible_contact(uuid,jsonb) to authenticated;
commit;
