import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {guideReceiptHeading,pendingGuideLines} from "../src/lib/dispatch-guide-text.ts";
import {parsePrintGuideIds,canPrintIssuedGuide,MAX_PRINT_GUIDES} from "../src/lib/issued-guide-print-policy.ts";
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const d={status:"En tránsito",dispatched_at:"2026-12-23T05:00:00Z",delivered_at:null,observations:"CAMPAÑA:"+id(1)+" · PREPARACIÓN FÍSICA CONFIRMADA · GUÍA DIRECTA DE CAMPAÑA"};
test("sólo documentos directos con salida real y recepción pendiente",()=>{
 assert.equal(canPrintIssuedGuide(d,[]),true);
 assert.equal(canPrintIssuedGuide(d,["Anulada"]),true);
 for(const status of ["Borrador","Pendiente","En preparación","Entregado conforme"])assert.equal(canPrintIssuedGuide({...d,status},[]),false);
 assert.equal(canPrintIssuedGuide({...d,delivered_at:d.dispatched_at},[]),false);
 assert.equal(canPrintIssuedGuide({...d,dispatched_at:null},[]),false);
 assert.equal(canPrintIssuedGuide({...d,observations:"Guía sin preparación"},[]),false);
 assert.equal(canPrintIssuedGuide(d,["En tránsito"]),false);
 assert.equal(canPrintIssuedGuide(d,[null]),false);
});
test("selección masiva explícita, acotada y sin duplicados",()=>{
 assert.deepEqual(parsePrintGuideIds([id(1),id(1),id(2)]),[id(1),id(2)]);
 assert.equal(parsePrintGuideIds([]),null);
 assert.equal(parsePrintGuideIds([id(1),"no-id"]),null);
 assert.equal(parsePrintGuideIds(Array.from({length:MAX_PRINT_GUIDES+1},(_,i)=>id(i))),null);
 assert.equal(parsePrintGuideIds(Array.from({length:MAX_PRINT_GUIDES},(_,i)=>id(i))).length,MAX_PRINT_GUIDES);
});
test("endpoint y PDF mantienen cantidades emitidas, autorización y páginas propias, sin registrar recepción",()=>{
 const route=readFileSync(new URL("../src/app/api/reports/issued-guides-print/route.ts",import.meta.url),"utf8"),pdf=readFileSync(new URL("../src/lib/dispatch-pdf.ts",import.meta.url),"utf8");
 assert.match(route,/supabase\.auth\.getUser/);
 assert.match(route,/canPrintIssuedGuide/);
 assert.match(route,/dispatchGuideQuantity\(l,false\)/);
 assert.match(route,/generarGuiasPdf\(documents\)/);
 assert.doesNotMatch(route,/\.rpc\(|\.insert\(|\.update\(|\.delete\(/);
 assert.match(pdf,/pdf\.getPages\(\)\.slice\(firstPage\)/);
 assert.match(pdf,/guideReceiptHeading\(input.deliveryStatus,input.deliveredAt\)/);
 assert.match(pdf,/________________________/);
});

test("la licitación de la guía viene del código del contrato, sin reescribir históricos",()=>{
 const route=readFileSync(new URL("../src/app/api/reports/issued-guides-print/route.ts",import.meta.url),"utf8"),pdf=readFileSync(new URL("../src/lib/dispatch-pdf.ts",import.meta.url),"utf8"),single=readFileSync(new URL("../src/app/despachos/[id]/guia/page.tsx",import.meta.url),"utf8");
 assert.match(route,/contracts\(name,code,clients/);
 assert.match(route,/tenderCode:c\?\.code\?\?null/);
 assert.match(pdf,/if\(input\.tenderCode!==undefined\)/);
 assert.match(pdf,/Código \/ ID de licitación/);
 assert.match(single,/isDirectCampaignGuide\(d\)&&!d\.delivered_at&&<p className="guideResponsible"><small>Código \/ ID de licitación/);
 assert.match(single,/contract\?\.code\|\|"Sin código registrado"/);
});

test("título fidedigno en papel emitido, recepción y diferencias",()=>{
 assert.equal(guideReceiptHeading("En tránsito",null),"GUÍA EMITIDA · RECEPCIÓN PENDIENTE");
 assert.equal(guideReceiptHeading("Entregado conforme",null),"RECEPCIÓN PENDIENTE");
 assert.equal(guideReceiptHeading("Entregado conforme",d.dispatched_at),"RECIBÍ CONFORME");
 assert.equal(guideReceiptHeading("Entrega con observaciones",d.dispatched_at),"ENTREGA CON OBSERVACIONES");
 assert.equal(guideReceiptHeading("Entrega parcial regularizada",d.dispatched_at),"ENTREGA PARCIAL REGULARIZADA");
 assert.notEqual(guideReceiptHeading(null,d.dispatched_at),"RECIBÍ CONFORME");
 assert.equal(pendingGuideLines([{pending_qty:0},{pending_qty:"2"},{pending_qty:3}]),2);
 const root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8");
 assert.match(read("src/app/despachos/[id]/guia/page.tsx"),/guideReceiptHeading\(d.status,d.delivered_at\)/);
 for(const name of ["src/lib/email-delivery.ts","src/app/api/reports/issued-guides-print/route.ts","src/app/api/reports/deliveries-zip/route.ts"])assert.match(read(name),/deliveryStatus:d.status/);
 assert.match(read("src/app/api/reports/deliveries-zip/route.ts"),/id_guia;estado;lineas_pendientes;saldo_por_material;modalidad_recepcion/);
});
