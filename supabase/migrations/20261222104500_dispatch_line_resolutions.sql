-- Post-entrega: separar necesidad cancelada, custodia y recepción firmada.
begin;
alter table public.dispatch_lines add column if not exists replacement_cancelled_qty numeric not null default 0
 check (replacement_cancelled_qty>=0);
create table public.dispatch_line_resolutions (
 request_id uuid primary key,dispatch_id uuid not null references public.dispatches(id),
 line_id uuid not null references public.dispatch_lines(id),
 actor_id uuid not null references public.user_profiles(id),kind text not null
 check(kind in ('warehouse_return','damage','unlocated','site_excess')),
 quantity numeric not null check(quantity>0 and quantity=trunc(quantity) and quantity::text not in ('NaN','Infinity','-Infinity')),
 reason text not null,created_at timestamptz not null default now(),
 inventory_movement_id uuid references public.inventory_movements(id)
);
create index dispatch_line_resolutions_line_idx on public.dispatch_line_resolutions(line_id);
alter table public.dispatch_line_resolutions enable row level security;
revoke all on public.dispatch_line_resolutions from public,anon,authenticated;
create function public.alemsi_resolution_campaign(p_campaign uuid,p_observations text)
returns uuid language sql immutable set search_path='' as $$
 select coalesce(p_campaign,(substring(coalesce(p_observations,'') from '(?:^| · )CAMPAÑA:([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})(?: · |$)'))::uuid)
$$;

-- Evita modificar lo firmado o cerrar custodia por el RPC histórico tras usar
-- regularización por línea. El saldo de reposición solo se escribe desde el diario.
create function public.alemsi_guard_dispatch_line_resolution() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_events bigint; v_closed numeric; v_cancelled numeric;
begin
 if tg_op='INSERT' then
  if new.replacement_cancelled_qty<>0 then raise exception 'No se admite cancelar reposición sin un registro de regularización';end if;
  return new;
 end if;
 select count(*),coalesce(sum(quantity) filter(where kind in ('warehouse_return','damage')),0),
  coalesce(sum(quantity) filter(where kind='site_excess'),0)
 into v_events,v_closed,v_cancelled from public.dispatch_line_resolutions where line_id=old.id;
 if new.replacement_cancelled_qty is distinct from v_cancelled then
  raise exception 'No se admite cancelar reposición sin un registro de regularización';
 end if;
 if v_events>0 and (
  new.dispatch_id is distinct from old.dispatch_id or new.material_id is distinct from old.material_id or
  new.required_qty is distinct from old.required_qty or new.delivered_qty is distinct from old.delivered_qty or
  new.pending_qty is distinct from old.required_qty-old.delivered_qty-v_closed
 ) then raise exception 'Guía firmada: el saldo solo se ajusta desde la regularización por línea';end if;
 return new;
end $$;
create trigger guard_dispatch_line_resolution before insert or update on public.dispatch_lines
 for each row execute function public.alemsi_guard_dispatch_line_resolution();

-- La cancelación reduce solamente la necesidad futura. Defensa para clientes
-- antiguos/otras llamadas al RPC de reserva: no volver a solicitar lo cancelado.
create function public.alemsi_guard_cancelled_replacement() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_d public.dispatches%rowtype; v_campaign uuid; v_cancelled numeric; v_coverage numeric; v_need numeric;
begin
 select * into v_d from public.dispatches where id=new.dispatch_id;
 v_campaign:=public.alemsi_resolution_campaign(v_d.campaign_id,v_d.observations);
 if v_campaign is null then return new;end if;
 perform pg_advisory_xact_lock(726411030);
 select coalesce(sum(l.replacement_cancelled_qty),0),
 coalesce(sum(case when d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado','Entregado')
 then least(l.required_qty,l.delivered_qty+l.replacement_cancelled_qty)
 when d.status in ('Borrador','Pendiente','En preparación','Preparado','Listo para despacho','Listo para ruta','En tránsito') then l.required_qty else 0 end),0)
 into v_cancelled,v_coverage from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id
 where l.material_id=new.material_id and d.installation_id=v_d.installation_id and d.status<>'Anulado'
 and public.alemsi_resolution_campaign(d.campaign_id,d.observations)=v_campaign;
 if v_cancelled=0 then return new;end if;
 select coalesce(sum(l.shortage_qty),0) into v_need from public.survey_lines l join public.surveys s on s.id=l.survey_id
 where s.campaign_id=v_campaign and s.installation_id=v_d.installation_id and s.status='Confirmada' and s.confirmed_at is not null and l.material_id=new.material_id;
 if new.required_qty>greatest(0,v_need-v_coverage) then raise exception 'La nueva guía incluye necesidad ya cancelada o cubierta. Actualiza el consolidado';end if;
 return new;
end $$;
create trigger guard_cancelled_replacement before insert on public.dispatch_lines
 for each row execute function public.alemsi_guard_cancelled_replacement();

create function public.regularize_dispatch_line_v1(p_request_id uuid,p_dispatch_id uuid,p_line_id uuid,p_kind text,p_quantity numeric,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_role text; v_d public.dispatches%rowtype; v_line public.dispatch_lines%rowtype;
 old_req public.dispatch_line_resolutions%rowtype; v_stock uuid; v_campaign uuid; v_need numeric; v_coverage numeric;
 v_pending numeric; v_cancelled numeric; v_reason text:=btrim(coalesce(p_reason,''));
begin
 select role into v_role from public.user_profiles where id=u and active;
 if v_role is null or v_role not in ('Admin Total','Admin','Bodega') then raise exception 'No autorizado para regularizar';end if;
 if p_request_id is null or p_dispatch_id is null or p_line_id is null or p_kind is null or p_kind not in ('warehouse_return','damage','unlocated','site_excess')
 or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity<=0 or p_quantity<>trunc(p_quantity)
 or char_length(v_reason)<5 or char_length(v_reason)>500 then raise exception 'Línea, cantidad entera y motivo de 5 a 500 caracteres obligatorios';end if;
 if p_kind='site_excess' and v_role not in ('Admin Total','Admin') then raise exception 'Solo Administración puede cancelar una reposición';end if;
 perform pg_advisory_xact_lock(726411030);
 select * into old_req from public.dispatch_line_resolutions where request_id=p_request_id;
 if found then
  if old_req.actor_id<>u or old_req.dispatch_id<>p_dispatch_id or old_req.line_id<>p_line_id or old_req.kind<>p_kind or old_req.quantity<>p_quantity or old_req.reason<>v_reason then raise exception 'Identificador de operación ya utilizado';end if;
  return jsonb_build_object('ok',true,'repeated',true,'closed',exists(select 1 from public.dispatches where id=p_dispatch_id and status='Entrega parcial regularizada'));
 end if;
 select * into v_d from public.dispatches where id=p_dispatch_id for update;
 select * into v_line from public.dispatch_lines where id=p_line_id and dispatch_id=p_dispatch_id for update;
 if v_d.id is null or v_line.id is null or v_d.status not in ('Entrega parcial','Entrega parcial regularizada') or v_d.delivered_at is null then
  raise exception 'La línea no pertenece a una entrega parcial registrada';
 end if;
 v_pending:=v_line.pending_qty;v_cancelled:=v_line.replacement_cancelled_qty;
 if p_kind in ('warehouse_return','damage','unlocated') and (v_d.status<>'Entrega parcial' or p_quantity>v_pending) then raise exception 'La cantidad supera el saldo físico pendiente';end if;
 if p_kind in ('warehouse_return','damage') then
  perform pg_advisory_xact_lock(hashtext(v_line.material_id::text));
  if not exists(select 1 from public.inventory_movements where dispatch_line_id=v_line.id and movement_type='dispatch' and signed_quantity=-v_line.required_qty) then raise exception 'No existe salida física verificada para regularizar';end if;
  if exists(select 1 from public.inventory_movements where dispatch_line_id=v_line.id and movement_type='adjustment') then raise exception 'Hay un ajuste histórico vinculado: Bodega debe conciliarlo antes de abonar o cerrar este saldo';end if;
 end if;
 if p_kind='site_excess' then
  if p_quantity>v_line.required_qty-v_line.delivered_qty-v_cancelled then raise exception 'La cantidad supera la diferencia de reposición en esta línea';end if;
  v_campaign:=public.alemsi_resolution_campaign(v_d.campaign_id,v_d.observations);
  if v_campaign is null or not exists(select 1 from public.campaigns where id=v_campaign and status='Abierta') then raise exception 'Solo se cancela reposición asociada a una campaña abierta';end if;
  select coalesce(sum(l.shortage_qty),0) into v_need from public.survey_lines l join public.surveys s on s.id=l.survey_id
   where s.campaign_id=v_campaign and s.installation_id=v_d.installation_id and s.status='Confirmada' and s.confirmed_at is not null and l.material_id=v_line.material_id;
  select coalesce(sum(case when d.status in ('Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado','Entregado')
    then least(l.required_qty,l.delivered_qty+l.replacement_cancelled_qty)
    when d.status in ('Borrador','Pendiente','En preparación','Preparado','Listo para despacho','Listo para ruta','En tránsito') then l.required_qty else 0 end),0)
   into v_coverage from public.dispatch_lines l join public.dispatches d on d.id=l.dispatch_id
   where l.material_id=v_line.material_id and d.installation_id=v_d.installation_id and d.status<>'Anulado'
    and public.alemsi_resolution_campaign(d.campaign_id,d.observations)=v_campaign;
  if p_quantity>greatest(0,v_need-v_coverage) then raise exception 'La necesidad ya está cubierta o reservada: revisa sus guías antes de cancelar';end if;
  v_cancelled:=v_cancelled+p_quantity;
 end if;
 if p_kind='warehouse_return' then
  -- Abono confirmado. No se usa dispatch_line_id para no entrar al conjunto
  -- de créditos históricos no verificados; el diario enlaza movimiento y línea.
  insert into public.inventory_movements(material_id,movement_type,quantity,signed_quantity,created_by,observation)
  values(v_line.material_id,'adjustment',p_quantity,p_quantity,u,'Retorno confirmado · guía '||v_d.id||' · línea '||v_line.id||' · '||v_reason)
  returning id into v_stock;
 end if;
 if p_kind in ('warehouse_return','damage') then v_pending:=v_pending-p_quantity;end if;
 insert into public.dispatch_line_resolutions(request_id,dispatch_id,line_id,actor_id,kind,quantity,reason,inventory_movement_id)
 values(p_request_id,p_dispatch_id,p_line_id,u,p_kind,p_quantity,v_reason,v_stock);
 if p_kind<>'unlocated' then
  update public.dispatch_lines set pending_qty=v_pending,replacement_cancelled_qty=v_cancelled where id=v_line.id;
 end if;
 if v_d.status='Entrega parcial' and not exists(select 1 from public.dispatch_lines where dispatch_id=p_dispatch_id and pending_qty>0) then
  update public.dispatches set status='Entrega parcial regularizada',updated_at=now() where id=p_dispatch_id;
  perform public.alemsi_update_route_progress(p_dispatch_id);
 end if;
 insert into public.activity_log(actor_id,module,action,entity_table,entity_id,new_data,observation)
 values(u,'Despachos','Registró regularización por línea','dispatches',p_dispatch_id,
  jsonb_build_object('request_id',p_request_id,'line_id',p_line_id,'material_id',v_line.material_id,'kind',p_kind,'quantity',p_quantity,'pending_qty',v_pending,'replacement_cancelled_qty',v_cancelled,'inventory_movement_id',v_stock),v_reason);
 return jsonb_build_object('ok',true,'pending_qty',v_pending,'replacement_cancelled_qty',v_cancelled,'closed',not exists(select 1 from public.dispatch_lines where dispatch_id=p_dispatch_id and pending_qty>0));
end $$;

revoke all on function public.alemsi_resolution_campaign(uuid,text) from public,anon,authenticated;
revoke all on function public.alemsi_guard_dispatch_line_resolution() from public,anon,authenticated;
revoke all on function public.alemsi_guard_cancelled_replacement() from public,anon,authenticated;
revoke all on function public.regularize_dispatch_line_v1(uuid,uuid,uuid,text,numeric,text) from public,anon,authenticated;
grant execute on function public.regularize_dispatch_line_v1(uuid,uuid,uuid,text,numeric,text) to authenticated;
-- Conserva la definición activa y modifica únicamente el agregado de
-- cumplimiento del cierre. Si no es la versión revisada, falla sin aplicar.
do $block$
declare src text; needle text:='sum(least(l.required_qty,l.delivered_qty))';
begin
 select pg_get_functiondef(to_regprocedure('public.validate_campaign_close()')) into src;
 if src is null or position('guías sin cierre físico' in src)=0 or strpos(src,needle)=0
   or length(src)-length(replace(src,needle,''))<>length(needle) then
  raise exception 'No se identifica el guard del cierre de campañas; revisar la definición activa antes de aplicar';
 end if;
 execute replace(src,needle,'sum(least(l.required_qty,l.delivered_qty+l.replacement_cancelled_qty))');
end $block$;
commit;
