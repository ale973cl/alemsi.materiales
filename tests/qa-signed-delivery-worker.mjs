import test from "node:test";
import assert from "node:assert/strict";
import {PDFDocument} from "pdf-lib";
import {attemptSignedDelivery,productionSignedDeliveryEnabled,validSignedPdf} from "../src/lib/signed-delivery-worker.ts";

const doc=await PDFDocument.create();doc.addPage().drawText("ALEMSI QA - Recibi 2 de 5");
const capturedPdf={filename:"guia-qa.pdf",contentType:"application/pdf",content:Buffer.from(await doc.save())};
const setup=(overrides={})=>{
 const calls=[],captured=[];
 return {calls,captured,deps:{
  prepare:async()=>{calls.push("prepare");return capturedPdf},
  archive:async p=>{calls.push("archive");assert.equal(p,capturedPdf)},
  markSending:async()=>{calls.push("claim");return true},
  send:async p=>{calls.push("send");captured.push(p);return{ok:true}},
  ...overrides
 }};
};
test("un PDF real válido se archiva antes de capturar un solo adjunto",async()=>{
 const f=setup();
 assert.equal(validSignedPdf(capturedPdf),true);
 assert.deepEqual(await attemptSignedDelivery(f.deps),{result:"sent",filename:"guia-qa.pdf"});
 assert.deepEqual(f.calls,["prepare","archive","claim","send"]);
 assert.equal(await PDFDocument.load(f.captured[0].content).then(x=>x.getPageCount()),1);
});
test("PDF ausente o truncado jamás llega al transporte",async()=>{
 for(const file of [null,{...capturedPdf,content:Buffer.from("%PDF-1.7\ntruncado")}]) {
  const f=setup({prepare:async()=>file});
  assert.equal((await attemptSignedDelivery(f.deps)).result,"retry");
  assert.deepEqual(f.captured,[]);
 }
});
test("fallo de Drive reintenta con un único envío cuando vuelve el archivo",async()=>{
 const f=setup({archive:async()=>{throw Error("Drive no disponible")}});
 assert.equal((await attemptSignedDelivery(f.deps)).result,"retry");
 assert.deepEqual(f.captured,[]);
 f.deps.archive=async()=>{};
 assert.equal((await attemptSignedDelivery(f.deps)).result,"sent");
 assert.equal(f.captured.length,1);
});
test("worker que perdió el lease no puede invocar el transporte",async()=>{
 const f=setup({markSending:async()=>false});
 assert.equal(await attemptSignedDelivery(f.deps),null);
 assert.deepEqual(f.captured,[]);
});
test("SMTP distingue un reintento seguro de aceptación ambigua",async()=>{
 for (const [errorType,result] of [["connection","retry"],["recipient_policy","blocked"],["delivery_unknown","unknown"]]) {
  const f=setup({send:async()=>({ok:false,errorType})});
  assert.equal((await attemptSignedDelivery(f.deps)).result,result);
 }
});

test("QA no se convierte en correo real al usar un build de producción",()=>{
 const flags={VERCEL_ENV:"production",ALEMSI_SIGNED_DELIVERY_SEND:"1",ALEMSI_SIGNED_DELIVERY_PROD_SUPABASE_REF:"productionref",NEXT_PUBLIC_SUPABASE_URL:"https://productionref.supabase.co"};
 assert.equal(productionSignedDeliveryEnabled(flags),true);
 assert.equal(productionSignedDeliveryEnabled({...flags,VERCEL_ENV:"preview"}),false);
 assert.equal(productionSignedDeliveryEnabled({...flags,NEXT_PUBLIC_SUPABASE_URL:"https://qaref.supabase.co"}),false);
 assert.equal(productionSignedDeliveryEnabled({...flags,ALEMSI_SIGNED_DELIVERY_SEND:undefined}),false);
});

test("con el envío pausado, producción sigue etiquetando sus trabajos como producción",async()=>{
 const {productionSignedDeliveryTarget,productionSignedDeliveryEnabled}=await import("../src/lib/signed-delivery-worker.ts");
 const prod={VERCEL_ENV:"production",ALEMSI_SIGNED_DELIVERY_PROD_SUPABASE_REF:"abc123",NEXT_PUBLIC_SUPABASE_URL:"https://abc123.supabase.co"};
 assert.equal(productionSignedDeliveryTarget(prod),true);
 assert.equal(productionSignedDeliveryEnabled(prod),false);
 assert.equal(productionSignedDeliveryEnabled({...prod,ALEMSI_SIGNED_DELIVERY_SEND:"1"}),true);
 assert.equal(productionSignedDeliveryTarget({...prod,NEXT_PUBLIC_SUPABASE_URL:"https://qa999.supabase.co"}),false);
 assert.equal(productionSignedDeliveryTarget({...prod,VERCEL_ENV:"preview"}),false);
});
