begin;
-- Additive: shared database, no operational rows modified by installation.
create or replace function public.inventory_count_task_v2(p_action text,p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 u uuid:=auth.uid(); profile record; manager boolean; t public.inventory_count_tasks%rowtype;
 task_id uuid; target uuid; item jsonb; snap jsonb; rows_data jsonb; inputs jsonb;
 material uuid; counted numeric; delta numeric; code text; reason_text text; movement uuid; adjusted integer:=0; conflicts text[]:=array[]::text[];
 expired numeric; damaged numeric; other_loss numeric; missing numeric; surplus numeric; losses jsonb; detail jsonb; cause record; physical_net numeric;
begin
 select id,role,active,full_name,email into profile from public.user_profiles where id=u;
 if u is null or not found or profile.active is distinct from true then raise exception 'Sesión no autorizada' using errcode='42501';end if;
 manager:=profile.role in ('Gerencia','Admin Total');
 if p_action='list' then
 return jsonb_build_object('ok',true,'tasks',coalesce((select jsonb_agg(to_jsonb(x)-'code_hash'-'code_by'-'code_until'-'attempts' order by x.created_at desc) from (select ict.*,p.full_name as assignee_name from public.inventory_count_tasks ict left join public.user_profiles p on p.id=ict.assigned_to where manager or ict.assigned_to=u order by ict.created_at desc limit 100)x),'[]'::jsonb),'assignees',case when manager then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',coalesce(full_name,email),'role',role)) from public.user_profiles where active and role in ('Admin','Operaciones','Bodega','Supervisora')),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 if p_action='create' then
 if not manager then raise exception 'Solo Gerencia asigna conteos' using errcode='42501';end if;
 target:=(p_payload->>'assignee')::uuid;
 if target=u or not exists(select 1 from public.user_profiles where id=target and active and role in ('Admin','Operaciones','Bodega','Supervisora')) then raise exception 'Encargado no válido';end if;
 lock table public.inventory_count_tasks in share row exclusive mode;
 if exists(select 1 from public.inventory_count_tasks where status in ('assigned','review')) then raise exception 'Existe una toma pendiente de cierre';end if;
 lock table public.inventory_movements in share row exclusive mode;
 select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'family',m.family,'presentation',m.presentation,'unit',m.unit,'code',m.supplier_code,'net',m.current_net_price,'snapshot',public.inventory_count_snapshot_v1(m.id)) order by m.family,m.name,m.id) into rows_data from public.materials m where m.active;
 if rows_data is null then raise exception 'No hay materiales activos';end if;
 insert into public.inventory_count_tasks(assigned_to,created_by,rows) values(target,u,rows_data) returning id into task_id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data) values(u,coalesce(profile.full_name,profile.email),'Inventario','Toma asignada','inventory_count_tasks',task_id,jsonb_build_object('assigned_to',target,'materials',jsonb_array_length(rows_data)));
 return jsonb_build_object('ok',true,'id',task_id);
 end if;
 task_id:=(p_payload->>'id')::uuid;
 select * into t from public.inventory_count_tasks where id=task_id for update;
 if not found or (not manager and t.assigned_to<>u) then raise exception 'Tarea no autorizada' using errcode='42501';end if;
 if p_action='start' then
 if t.assigned_to<>u or t.status<>'assigned' then raise exception 'Tarea no disponible para conteo' using errcode='42501';end if;
 -- Do not rebase an existing draft or a previously started count.
 if exists(select 1 from jsonb_array_elements(t.rows) r where r?'started_at' or jsonb_typeof(r->'counted')='number') then
  return jsonb_build_object('ok',true);
 end if;
 lock table public.inventory_movements in share row exclusive mode;
 select jsonb_agg(r||jsonb_build_object('snapshot',public.inventory_count_snapshot_v1((r->>'id')::uuid),'started_at',now()) order by ord)
 into rows_data from jsonb_array_elements(t.rows) with ordinality as source(r,ord);
 update public.inventory_count_tasks set rows=rows_data where id=t.id;
 return jsonb_build_object('ok',true);
 end if;
 if p_action in ('draft','submit') then
 if t.assigned_to<>u or t.status<>'assigned' then raise exception 'Tarea no disponible para conteo' using errcode='42501';end if;
 if not exists(select 1 from jsonb_array_elements(t.rows) r where r?'started_at' or jsonb_typeof(r->'counted')='number') then raise exception 'Inicia el conteo antes de guardar';end if;
 inputs:=p_payload->'counts';losses:=coalesce(p_payload->'losses','{}'::jsonb);reason_text:=btrim(coalesce(p_payload->>'reason',''));
 if jsonb_typeof(inputs) is distinct from 'object' or jsonb_typeof(losses) is distinct from 'object' or length(reason_text)>500 then raise exception 'Conteo o motivo inválido';end if;
 if exists(select 1 from (select jsonb_object_keys(inputs) k union select jsonb_object_keys(losses) k) keys where not exists(select 1 from jsonb_array_elements(t.rows) x where x->>'id'=keys.k)) then raise exception 'Material ajeno a la toma';end if;
 rows_data:='[]'::jsonb;
 for item in select value from jsonb_array_elements(t.rows) loop
 if inputs ? (item->>'id') then
 if jsonb_typeof(inputs->(item->>'id')) is distinct from 'number' then raise exception 'Cantidad inválida';end if;
 counted:=(inputs->>(item->>'id'))::numeric;
 if counted<0 or counted<>trunc(counted) or counted>1000000000 then raise exception 'Usa unidades comerciales completas';end if;
 item:=item||jsonb_build_object('counted',counted);
 end if;
 if losses ? (item->>'id') then item:=item||jsonb_build_object('losses',losses->(item->>'id'));end if;
 detail:=coalesce(item->'losses','{}'::jsonb);
 if jsonb_typeof(detail) is distinct from 'object' then raise exception 'Detalle de merma inválido';end if;
 for cause in select key,value from jsonb_each(detail) where key in ('expired','damaged','other') loop
  if jsonb_typeof(cause.value)<>'number' or (cause.value#>>'{}')::numeric<0 or (cause.value#>>'{}')::numeric<>trunc((cause.value#>>'{}')::numeric) or (cause.value#>>'{}')::numeric>1000000000 then raise exception 'Merma inválida';end if;
 end loop;
 expired:=coalesce((detail->>'expired')::numeric,0);damaged:=coalesce((detail->>'damaged')::numeric,0);other_loss:=coalesce((detail->>'other')::numeric,0);
 if length(coalesce(detail->>'note',''))>500 then raise exception 'Observación demasiado extensa';end if;
 if item?'counted' and expired+damaged+other_loss>(item->>'counted')::numeric then raise exception 'La merma física supera lo encontrado';end if;
 if p_action='submit' then
  if not(item?'counted') or jsonb_typeof(item->'counted')<>'number' then raise exception 'Completa todos los materiales';end if;
  counted:=(item->>'counted')::numeric;
  if (counted<>(item->'snapshot'->>'stock')::numeric or expired+damaged+other_loss>0) and length(btrim(coalesce(detail->>'note','')))<5 then raise exception 'Justifica las diferencias de cada material';end if;
 end if;
 rows_data:=rows_data||jsonb_build_array(item);
 end loop;
 if p_action='submit' and length(reason_text)<5 then raise exception 'Indica una observación de al menos 5 caracteres';end if;
 update public.inventory_count_tasks set rows=rows_data,reason=reason_text,submitted_at=case when p_action='submit' then now() else null end,status=case when p_action='submit' then 'review' else 'assigned' end where id=t.id;
 if p_action='submit' then insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,observation) values(u,coalesce(profile.full_name,profile.email),'Inventario','Conteo enviado','inventory_count_tasks',t.id,reason_text);end if;
 return jsonb_build_object('ok',true);
 end if;
 if not manager or t.assigned_to=u then raise exception 'Aprobación exclusiva de Gerencia' using errcode='42501';end if;
 if p_action='reject' and t.status in ('assigned','review') then
 reason_text:=btrim(coalesce(p_payload->>'reason',''));if length(reason_text) not between 5 and 500 then raise exception 'Indica el motivo del rechazo';end if;
 update public.inventory_count_tasks set status='rejected',code_hash=null,code_until=null,approved_by=u,approved_at=now(),rejection_reason=reason_text where id=t.id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,observation) values(u,coalesce(profile.full_name,profile.email),'Inventario','Toma rechazada','inventory_count_tasks',t.id,reason_text);
 return jsonb_build_object('ok',true);
 end if;
 if t.status<>'review' then raise exception 'La toma no está pendiente de aprobación';end if;
 if p_action='issue' then
 code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
 update public.inventory_count_tasks set code_hash=encode(sha256(convert_to(t.id::text||code,'UTF8')),'hex'),code_by=u,code_until=now()+interval '5 minutes',attempts=0 where id=t.id;
 return jsonb_build_object('ok',true,'code',code);
 end if;
 if p_action<>'approve' then raise exception 'Acción inválida';end if;
 if t.code_by is distinct from u or t.code_hash is null or t.code_until is null or t.code_until<=now() or t.attempts>=5 then return jsonb_build_object('ok',false,'error','Genera una nueva clave de aprobación');end if;
 if t.code_hash<>encode(sha256(convert_to(t.id::text||upper(btrim(coalesce(p_payload->>'code',''))),'UTF8')),'hex') then
 update public.inventory_count_tasks set attempts=attempts+1 where id=t.id;
 return jsonb_build_object('ok',false,'error','Clave incorrecta');
 end if;
 lock table public.inventory_movements in share row exclusive mode;
 for item in select value from jsonb_array_elements(t.rows) loop
 material:=(item->>'id')::uuid;detail:=coalesce(item->'losses','{}'::jsonb);
 if jsonb_typeof(item->'counted') is distinct from 'number' then raise exception 'Completa todos los materiales';end if;
 -- A line without a proposed movement cannot overwrite any subsequent Kardex movement.
 if (item->>'counted')::numeric=(item->'snapshot'->>'stock')::numeric and
    coalesce((detail->>'expired')::numeric,0)+coalesce((detail->>'damaged')::numeric,0)+coalesce((detail->>'other')::numeric,0)=0 then
   continue;
 end if;
 snap:=public.inventory_count_snapshot_v1(material);
 if snap is distinct from item->'snapshot' then conflicts:=array_append(conflicts,coalesce(item->>'name',material::text));continue;end if;
 if not exists(select 1 from public.materials where id=material and active) then raise exception 'Material inactivo durante el conteo';end if;
 if (snap->>'stock')::numeric<0 or (snap->>'stock')::numeric<>trunc((snap->>'stock')::numeric) then raise exception 'Saldo negativo o fraccionario previo: conciliar antes de aprobar';end if;
 if exists(select 1 from public.inventory_movements m join public.dispatch_lines l on l.id=m.dispatch_line_id join public.dispatches d on d.id=l.dispatch_id where m.material_id=material and m.movement_type='adjustment' and m.signed_quantity>0 and d.status='Entrega parcial' and l.pending_qty>0) then raise exception 'Existen retornos pendientes de regularización';end if;
 end loop;
 if cardinality(conflicts)>0 then
  return jsonb_build_object('ok',false,'conflicts',to_jsonb(conflicts),'error','Cambió el Kardex de: '||array_to_string(conflicts,'; ')||'. Verifica solo esos materiales. No se aplicó ningún ajuste.');
 end if;
 for item in select value from jsonb_array_elements(t.rows) loop
 material:=(item->>'id')::uuid;counted:=(item->>'counted')::numeric;detail:=coalesce(item->'losses','{}'::jsonb);
 expired:=coalesce((detail->>'expired')::numeric,0);damaged:=coalesce((detail->>'damaged')::numeric,0);other_loss:=coalesce((detail->>'other')::numeric,0);
 missing:=greatest((item->'snapshot'->>'stock')::numeric-counted,0);surplus:=greatest(counted-(item->'snapshot'->>'stock')::numeric,0);
 -- Distinct signed movements preserve losses even when an offsetting surplus makes the net change zero.
 for cause in select * from (values ('Sobrante encontrado',surplus),('Faltante no encontrado',-missing),('Merma por vencimiento',-expired),('Merma por daño',-damaged),('Otra merma',-other_loss)) v(label,amount) where amount<>0 loop
 delta:=cause.amount;
 insert into public.inventory_movements(material_id,movement_type,quantity,signed_quantity,created_by,observation) values(material,'adjustment',abs(delta),delta,u,cause.label||' · Toma física aprobada '||t.id::text||' · '||coalesce(detail->>'note',t.reason)) returning id into movement;
 adjusted:=adjusted+1;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data,observation) values(u,coalesce(profile.full_name,profile.email),'Inventario',cause.label,'inventory_movements',movement,jsonb_build_object('task_id',t.id,'material_id',material,'counted_by',t.assigned_to,'before',item->'snapshot'->'stock','physical_found',counted,'usable',counted-expired-damaged-other_loss,'difference',delta,'unit_net',item->'net','net_value',abs(delta)*(item->>'net')::numeric),coalesce(detail->>'note',t.reason));
 end loop;
 end loop;
 update public.inventory_count_tasks set status='approved',approved_by=u,approved_at=now(),code_hash=null,code_until=null where id=t.id;
 insert into public.activity_log(actor_id,actor_name,module,action,entity_table,entity_id,new_data) values(u,coalesce(profile.full_name,profile.email),'Inventario','Toma aprobada','inventory_count_tasks',t.id,jsonb_build_object('adjusted',adjusted,'counted_by',t.assigned_to));
 return jsonb_build_object('ok',true,'adjusted',adjusted);
end $$;
revoke all on function public.inventory_count_task_v2(text,jsonb) from public,anon;
grant execute on function public.inventory_count_task_v2(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
