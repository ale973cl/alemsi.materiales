begin;
-- One route delivery engine, two explicit modes. No historical updates or stock changes.
CREATE OR REPLACE FUNCTION public.register_dispatch_delivery_core_v3(p_dispatch_id uuid, p_lines jsonb, p_recipient_name text, p_recipient_rut text, p_recipient_role text, p_observations text, p_signature text, p_without_signature boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();v_role text;v_d public.dispatches%rowtype;v_line jsonb;v_id uuid;v_qty numeric;v_required numeric;v_pending numeric;v_final text;
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null then raise exception 'Sesión no válida';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 if v_d.id is null or v_d.status<>'En tránsito' then raise exception 'La guía debe estar en tránsito y no puede confirmarse dos veces';end if;
 if not exists(select 1 from public.delivery_route_dispatches x join public.delivery_routes r on r.id=x.route_id where x.dispatch_id=p_dispatch_id and r.status in ('En tránsito','Parcialmente entregada') and (r.delivery_assignee_id=u or v_role in ('Admin Total','Admin','Bodega'))) then raise exception 'La guía no pertenece a una ruta iniciada o autorizada';end if;
 if v_role not in ('Admin Total','Admin','Bodega','Supervisora','Gerencia') then raise exception 'Sin autorización de entrega';end if;
 if nullif(btrim(p_recipient_name),'') is null or nullif(btrim(p_recipient_rut),'') is null or p_without_signature is null or ((nullif(btrim(p_signature),'') is null) is distinct from p_without_signature) then raise exception 'Indica receptor y RUT, y firma o declara recepción sin firma';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Líneas inválidas';end if;
 if jsonb_array_length(p_lines)=0 or jsonb_array_length(p_lines)<>(select count(*) from public.dispatch_lines where dispatch_id=p_dispatch_id) or jsonb_array_length(p_lines)<>(select count(distinct x->>'line_id') from jsonb_array_elements(p_lines) x) then raise exception 'Registra todas las líneas sin duplicados';end if;
 for v_line in select value from jsonb_array_elements(p_lines) loop
  v_id:=(v_line->>'line_id')::uuid;v_qty:=(v_line->>'delivered_qty')::numeric;
  select required_qty into v_required from public.dispatch_lines where id=v_id and dispatch_id=p_dispatch_id;
  if v_required is null or v_qty is null or v_qty::text in ('NaN','Infinity','-Infinity') or v_qty<0 or v_qty>v_required then raise exception 'Cantidad entregada inválida';end if;
  if not exists(select 1 from public.inventory_movements where dispatch_line_id=v_id and movement_type='dispatch' and signed_quantity=-v_required) then raise exception 'No existe salida física verificada para la guía';end if;
  update public.dispatch_lines set delivered_qty=v_qty,pending_qty=v_required-v_qty where id=v_id;
 end loop;
 select coalesce(sum(pending_qty),0) into v_pending from public.dispatch_lines where dispatch_id=p_dispatch_id;
 if v_pending>0 and nullif(btrim(p_observations),'') is null then raise exception 'Indica el motivo de la diferencia';end if;
 v_final:=case when v_pending>0 then 'Entrega parcial' when nullif(btrim(p_observations),'') is not null then 'Entrega con observaciones' else 'Entregado conforme' end;
 -- No stock credit here: the vehicle already took the full quantity.
 update public.dispatches set status=v_final,recipient_name=btrim(p_recipient_name),recipient_rut=btrim(p_recipient_rut),recipient_role=nullif(btrim(p_recipient_role),''),recipient_signature=case when p_without_signature then null else p_signature end,observations=concat_ws(' · ',nullif(v_d.observations,''),nullif(btrim(p_observations),''),case when p_without_signature then 'RECEPCION SIN FIRMA DIGITAL' end),delivered_by=u,delivered_at=now(),updated_at=now() where id=p_dispatch_id;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation) values(u,'Despachos','Registró entrega verificada','dispatches',p_dispatch_id,jsonb_build_object('status',v_final,'pending_units',v_pending,'without_signature',p_without_signature),p_observations);
 perform public.alemsi_update_route_progress(p_dispatch_id);
 return v_final;
end $function$;
revoke all on function public.register_dispatch_delivery_core_v3(uuid,jsonb,text,text,text,text,text,boolean) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.register_dispatch_delivery_v2(p_dispatch_id uuid, p_lines jsonb, p_recipient_name text, p_recipient_rut text, p_recipient_role text, p_observations text, p_signature text) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT public.register_dispatch_delivery_core_v3(p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature,false) $$;
CREATE FUNCTION public.register_dispatch_delivery_unsigned_v1(p_dispatch_id uuid, p_lines jsonb, p_recipient_name text, p_recipient_rut text, p_recipient_role text, p_observations text, p_signature text) RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT public.register_dispatch_delivery_core_v3(p_dispatch_id,p_lines,p_recipient_name,p_recipient_rut,p_recipient_role,p_observations,p_signature,true) $$;
revoke all on function public.register_dispatch_delivery_v2(uuid,jsonb,text,text,text,text,text) from public,anon;
revoke all on function public.register_dispatch_delivery_unsigned_v1(uuid,jsonb,text,text,text,text,text) from public,anon;
grant execute on function public.register_dispatch_delivery_v2(uuid,jsonb,text,text,text,text,text) to authenticated;
grant execute on function public.register_dispatch_delivery_unsigned_v1(uuid,jsonb,text,text,text,text,text) to authenticated;
commit;
