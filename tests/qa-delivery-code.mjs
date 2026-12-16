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
