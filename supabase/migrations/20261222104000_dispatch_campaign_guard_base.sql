-- Compatibilidad comprobada contra el esquema compartido de 22/12.
begin;
-- Restore guards missing in the shared database, preserving existing guide
-- numbering and stock engine. Fail closed on unexpected or preexisting guard.
do $preflight$
declare src text;
begin
 if to_regprocedure('public.alemsi_manual_line_guard_v1()') is not null then
  raise exception 'Guard manual ya existente; no reinstalar sin verificar';
 end if;
 select pg_get_functiondef(to_regprocedure('public.validate_campaign_close()')) into src;
 if src is null or position('No se puede cerrar una campaña con instalaciones pendientes sin justificación' in src)=0
    or position('sum(least(l.required_qty,l.delivered_qty))' in src)>0 then
  raise exception 'La definición de cierre cambió; revisar antes de migrar';
 end if;
end $preflight$;
create or replace function public.alemsi_manual_line_guard_v1() returns trigger
language plpgsql security definer set search_path='' as $$
declare d public.dispatches%rowtype; site public.installations%rowtype; k public.contracts%rowtype;
 mat public.materials%rowtype; maxqty numeric; usedqty numeric; freeqty numeric; usednet numeric; start_month timestamptz; end_month timestamptz; requested numeric;
begin
 if tg_op='UPDATE' then
  if new.dispatch_id is distinct from old.dispatch_id or new.material_id is distinct from old.material_id or new.required_qty is distinct from old.required_qty then raise exception 'Anula la guía y genera una nueva para cambiar las cantidades reservadas';end if;
  return new;
 end if;
 perform pg_advisory_xact_lock(726411030);
 select * into strict d from public.dispatches where id=new.dispatch_id;
 -- The confirmed campaign path already uses the same reservation RPC and requirement balance.
 if d.campaign_id is not null or coalesce(d.observations,'') ~ 'CAMPAÑA:[0-9a-fA-F-]{36}' then return new;end if;
 select * into strict site from public.installations where id=d.installation_id and active;
 select * into strict k from public.contracts where id=site.contract_id and active;
 select * into strict mat from public.materials where id=new.material_id;
 if d.contract_id is distinct from k.id then raise exception 'Contrato de destino inválido';end if;
 if exists(select 1 from public.campaign_installations ci join public.campaigns c on c.id=ci.campaign_id where ci.installation_id=site.id and c.status='Abierta') then raise exception 'La instalación tiene campaña abierta. Genera la guía desde su necesidad confirmada';end if;
 requested:=new.required_qty;
 if requested is null or requested::text in ('NaN','Infinity','-Infinity') or requested<=0 or requested<>trunc(requested) then raise exception 'Cantidad inválida';end if;
 select cm.authorized_qty into maxqty from public.contract_materials cm where cm.contract_id=k.id and cm.installation_id=site.id and cm.material_id=mat.id and cm.authorized and coalesce(cm.coverage_status,'included') not in ('not_included','client_provided');
 if not mat.active or coalesce(maxqty,0)<=0 then raise exception '%: no autorizado para %',mat.name,site.name;end if;
 if mat.current_net_price is null or mat.current_net_price<=0 then raise exception 'Sin costo neto válido: %',mat.name;end if;
 start_month:=date_trunc('month',now() at time zone 'America/Santiago') at time zone 'America/Santiago';
 end_month:=(date_trunc('month',now() at time zone 'America/Santiago')+interval '1 month') at time zone 'America/Santiago';
 -- No price snapshot exists on legacy dispatch lines: use the current net master price, fail closed if missing.
 if exists(select 1 from public.dispatches g join public.dispatch_lines l on l.dispatch_id=g.id left join public.materials m on m.id=l.material_id where g.contract_id=k.id and g.created_at>=start_month and g.created_at<end_month and (g.status in ('Borrador','Pendiente','En preparación','Preparado','Listo para despacho','Listo para ruta','En tránsito') or (g.status in ('Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') and l.delivered_qty>0)) and (m.current_net_price is null or m.current_net_price<=0)) then raise exception 'Consumo del contrato sin costo neto válido';end if;
 with covered as (select g.installation_id,l.material_id,m.current_net_price,case when g.status in ('Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') then least(l.required_qty,l.delivered_qty) when g.status in ('Borrador','Pendiente','En preparación','Preparado','Listo para despacho','Listo para ruta','En tránsito') then l.required_qty else 0 end qty from public.dispatches g join public.dispatch_lines l on l.dispatch_id=g.id join public.materials m on m.id=l.material_id where g.contract_id=k.id and g.created_at>=start_month and g.created_at<end_month and g.status<>'Anulado')
 select coalesce(sum(qty) filter(where installation_id=site.id and material_id=mat.id),0),coalesce(sum(qty*current_net_price),0) into usedqty,usednet from covered;
 if requested>greatest(maxqty-usedqty,0) then raise exception '%: saldo autorizado insuficiente para %, disponible %, solicitado %',mat.name,site.name,greatest(maxqty-usedqty,0),requested;end if;
 perform pg_advisory_xact_lock(hashtext(mat.id::text));
 select coalesce(sum(signed_quantity),0) into freeqty from public.inventory_movements where material_id=mat.id;
 freeqty:=freeqty-public.alemsi_legacy_unverified_stock(mat.id)-(select coalesce(sum(l.required_qty),0) from public.dispatch_lines l join public.dispatches g on g.id=l.dispatch_id where l.material_id=mat.id and g.status in ('Borrador','Pendiente','En preparación','Preparado','Listo para despacho','Listo para ruta'));
 if requested>greatest(freeqty,0) then raise exception '%: stock libre insuficiente, disponible %',mat.name,greatest(freeqty,0);end if;
 if k.net_budget is null or k.net_budget<=0 then raise exception 'Presupuesto neto mensual del contrato no configurado';end if;
 if requested*mat.current_net_price>greatest(k.net_budget-usednet,0) then raise exception 'Presupuesto neto mensual insuficiente, disponible %',greatest(k.net_budget-usednet,0);end if;
 return new;
end $$;
revoke all on function public.alemsi_manual_line_guard_v1() from public,anon,authenticated;
drop trigger if exists alemsi_manual_line_guard on public.dispatch_lines;
create trigger alemsi_manual_line_guard before insert or update of dispatch_id,material_id,required_qty on public.dispatch_lines for each row execute function public.alemsi_manual_line_guard_v1();
-- Only the reservation RPC may create guides; definer functions keep their existing access.
revoke execute on function public.create_dispatch_v1(uuid,jsonb,text) from public,anon,authenticated;
revoke insert on public.dispatches,public.dispatch_lines from anon,authenticated;
create or replace function public.validate_campaign_close() returns trigger
language plpgsql security definer set search_path='' as $$
declare missing_lines bigint; missing_units numeric; pending_guides bigint;
begin
 if new.status='Cerrada' and old.status is distinct from new.status then
  perform pg_advisory_xact_lock(726411030);
  if not exists(select 1 from public.campaign_installations ci where ci.campaign_id=new.id) then raise exception 'Campaña sin instalaciones';end if;
  if exists(select 1 from public.campaign_installations ci where ci.campaign_id=new.id and ci.status<>'Completada' and nullif(btrim(ci.justification),'') is null) then raise exception 'Instalaciones pendientes sin justificación';end if;
  if exists(select 1 from public.campaign_installations ci where ci.campaign_id=new.id and ci.status='Completada' and not exists(select 1 from public.surveys s where s.campaign_id=new.id and s.installation_id=ci.installation_id)) then raise exception 'Instalación sin requerimiento';end if;
  select count(*) into pending_guides from public.dispatches d where (d.campaign_id=new.id or (d.campaign_id is null and position('CAMPAÑA:'||new.id::text in coalesce(d.observations,''))>0)) and d.status not in ('Anulado','Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial regularizada','Rechazado/No entregado');
  with delivered as (select d.installation_id,l.material_id,sum(least(l.required_qty,l.delivered_qty)) qty from public.dispatches d join public.dispatch_lines l on l.dispatch_id=d.id where (d.campaign_id=new.id or (d.campaign_id is null and position('CAMPAÑA:'||new.id::text in coalesce(d.observations,''))>0)) and d.status in ('Entregado','Entregado conforme','Entrega con observaciones','Entrega parcial','Entrega parcial regularizada','Rechazado/No entregado') group by d.installation_id,l.material_id),
  need as (select s.installation_id,l.material_id,sum(l.shortage_qty) qty from public.surveys s join public.survey_lines l on l.survey_id=s.id where s.campaign_id=new.id group by s.installation_id,l.material_id),
  missing as (select greatest(n.qty-coalesce(d.qty,0),0) qty from need n left join delivered d using(installation_id,material_id))
  select count(*) filter(where qty>0),coalesce(sum(qty),0) into missing_lines,missing_units from missing;
  if missing_lines>0 or pending_guides>0 then raise exception 'No se puede cerrar: % líneas de necesidad pendientes (% unidades), % guías sin cierre físico',missing_lines,missing_units,pending_guides;end if;
 end if;
 return new;
end $$;
revoke all on function public.validate_campaign_close() from public,anon,authenticated;
commit;
