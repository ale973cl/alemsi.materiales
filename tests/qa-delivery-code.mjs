import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {normalizeDeliveryCode,deliveredByLabel,isMissingDeliveryPeopleTable} from '../src/lib/delivery-people.ts';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('el código de quien entrega es de 4 dígitos y conserva ceros a la izquierda',()=>{
 assert.equal(normalizeDeliveryCode('0506'),'0506');
 assert.equal(normalizeDeliveryCode(' 1234 '),'1234');
 assert.equal(normalizeDeliveryCode('123'),null);
 assert.equal(normalizeDeliveryCode('12345'),null);
 assert.equal(normalizeDeliveryCode('12a4'),null);
 assert.equal(normalizeDeliveryCode(506),null);
});

test('la guía usa el nombre del código antes que la cuenta de la sesión',()=>{
 assert.equal(deliveredByLabel({delivered_by_name:'María Pérez'},{full_name:'Operaciones'}),'María Pérez');
 assert.equal(deliveredByLabel({delivered_by_name:null},{full_name:'Operaciones'}),'Operaciones');
 assert.equal(deliveredByLabel({},null),'—');
});

test('sin la migración aplicada, la entrega sigue como antes',()=>{
 assert.equal(isMissingDeliveryPeopleTable({code:'PGRST205',message:'Could not find the table public.delivery_people in the schema cache'}),true);
 assert.equal(isMissingDeliveryPeopleTable({code:'42P01',message:'relation "public.delivery_people" does not exist'}),true);
 assert.equal(isMissingDeliveryPeopleTable({code:'23505',message:'duplicate key'}),false);
 assert.equal(isMissingDeliveryPeopleTable(null),false);
});

test('contrato: código pedido al confirmar, validado en servidor y llevado a guía, PDF, correo y ZIP',()=>{
 const migration=read('supabase/migrations/20261216235000_entregado_por_codigo_corto.sql');
 assert.match(migration,/code ~ '\^\[0-9\]\{4\}\$'/);
 assert.match(migration,/add column if not exists delivered_by_name/);
 assert.match(migration,/set_dispatch_deliverer_v1/);
 const modal=read('src/components/modules/DeliveryRegistrationModal.tsx');
 assert.match(modal,/Código de quien entrega/);
 assert.match(modal,/codeRequired&&!deliverer/);
 assert.match(modal,/delivererCode:deliverer\?delivererCode:undefined/);
 const action=read('src/app/dispatch-actions.ts');
 assert.match(action,/Ingresa el código de 4 dígitos de quien entrega/);
 assert.match(action,/set_dispatch_deliverer_v1/);
 assert.ok(action.indexOf('delivery_people')<action.indexOf('register_dispatch_delivery_v2'),'el código se valida antes de registrar la entrega');
 assert.match(read('src/app/despachos/[id]/guia/page.tsx'),/delivered_by_name/);
 assert.match(read('src/lib/email-delivery.ts'),/delivered_by_name/);
 assert.match(read('src/app/api/reports/deliveries-zip/route.ts'),/d\.delivered_by_name\|\|names\.get/);
 const masters=read('src/components/modules/MastersModule.tsx');
 assert.match(masters,/"centers","deliverers"\]:\["materials"\]/);
 const actions=read('src/app/delivery-people-actions.ts');
 assert.doesNotMatch(actions,/throw new Error/);
});

import {isFinalDeliveryStatus,deliveryAlreadyRegisteredMessage,deliveryNotInTransitMessage} from "../src/lib/delivery-idempotency.ts";
import {readFileSync as readSrc} from "node:fs";

test("registrar dos veces la misma guía responde 'ya registrada' en vez de un error oculto",()=>{
  for(const s of ["Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada"])assert.equal(isFinalDeliveryStatus(s),true,s);
  for(const s of ["En tránsito","En preparación","Preparada","",null])assert.equal(isFinalDeliveryStatus(s),false,String(s));
  assert.match(deliveryAlreadyRegisteredMessage("GI0086","Entregado conforme"),/GI0086 ya estaba registrada \(Entregado conforme\)\. No se volvió a descontar stock\./);
  assert.match(deliveryNotInTransitMessage("GI0090","Preparada"),/no está en tránsito \(estado: Preparada\)/);
  const action=readSrc(new URL("../src/app/dispatch-actions.ts",import.meta.url),"utf8");
  const body=action.slice(action.indexOf("export async function registerDeliveryWithEmail"),action.indexOf("async function registerDeliveryCore"));
  assert.match(body,/Promise<DeliveryResult>/);
  assert.match(body,/catch\(e\)/,"la acción no debe lanzar errores ocultos");
  const modal=readSrc(new URL("../src/components/modules/DeliveryRegistrationModal.tsx",import.meta.url),"utf8");
  assert.match(modal,/if\(submitted\.current\)return;submitted\.current=true;/,"bloquea el doble envío");
  assert.match(modal,/if\(!result\.ok\)/);
});

test("abrir el formulario de entrega no muestra «Entrega registrada» antes de confirmar",()=>{
  const routes=readSrc(new URL("../src/components/modules/DeliveryRoutesModule.tsx",import.meta.url),"utf8");
  const start=routes.slice(routes.indexOf("const startDelivery"),routes.indexOf("onRegisterDelivery?.(x.dispatches)"));
  assert.doesNotMatch(start,/setLastDone\(\{/,"el aviso de éxito no puede fijarse al abrir el formulario");
  assert.match(routes,/if\(startedRef\.current\)\{setLastDone\(startedRef\.current\)/,"el aviso aparece solo tras la confirmación (reloadSignal)");
});

test("el botón «Confirmar entrega» queda pegado abajo del formulario sin tapar materiales",()=>{
  const modal=readSrc(new URL("../src/components/modules/DeliveryRegistrationModal.tsx",import.meta.url),"utf8");
  for(const m of modal.matchAll(/\.deliveryFormV3\{[^}]*\}/g))assert.doesNotMatch(m[0],/padding-bottom:(?!0[;}])/,"un padding-bottom en el formulario hace flotar el botón sticky a media altura");
  assert.match(modal,/\.deliveryStickyAction\{position:sticky;bottom:0;[^}]*background:#fff/);
});

test("en móvil el formulario de entrega queda sobre la barra inferior de accesos",()=>{
  const modal=readSrc(new URL("../src/components/modules/DeliveryRegistrationModal.tsx",import.meta.url),"utf8");
  const dock=readSrc(new URL("../src/app/mobile-operations.css",import.meta.url),"utf8");
  const dockZ=Number(/\.operationsMobileDock\{position:fixed;z-index:(\d+)/.exec(dock)[1]);
  const modalZ=Number(/\.deliveryModalBg\{align-items:center;z-index:(\d+)/.exec(modal)[1]);
  assert.ok(modalZ>dockZ,`el modal (${modalZ}) debe quedar sobre la barra móvil (${dockZ}) para no tapar el botón Confirmar`);
});

test("con el formulario de entrega abierto se oculta la barra móvil que tapaba el botón",()=>{
  const modal=readSrc(new URL("../src/components/modules/DeliveryRegistrationModal.tsx",import.meta.url),"utf8");
  const dock=readSrc(new URL("../src/app/mobile-operations.css",import.meta.url),"utf8");
  assert.match(modal,/document\.body\.classList\.add\("deliveryModalOpen"\)/);
  assert.match(modal,/classList\.remove\("deliveryModalOpen"\)/,"al cerrar vuelve la barra");
  assert.match(dock,/body\.deliveryModalOpen \.operationsMobileDock\{display:none!important\}/);
});
