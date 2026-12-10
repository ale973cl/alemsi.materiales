import test from "node:test";
import assert from "node:assert/strict";
import {crc32,deflateSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {PDFDocument,PDFName,PDFRawStream,decodePDFRawStream} from "pdf-lib";
import {dispatchEvidenceQuantity,hasDispatchCanvasInk} from "../src/lib/dispatch-evidence.ts";
import {DispatchSignatureError,readDispatchSignature} from "../src/lib/dispatch-signature.ts";

// server-only is a Next.js build marker; Node tests run the actual server renderer.
const hooks=registerHooks({resolve(specifier,context,next){
 if(specifier==="server-only")return {url:"data:text/javascript,export%20%7B%7D",shortCircuit:true};
 return next(specifier,context);
}});
const {generarGuiaPdf}=await import("../src/lib/dispatch-pdf.ts");
hooks.deregister();

const PNG_HEAD=Buffer.from("89504e470d0a1a0a","hex");
function chunk(name,data){
 const size=Buffer.alloc(4);size.writeUInt32BE(data.length);
 const body=Buffer.concat([Buffer.from(name),data]);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(body));
 return Buffer.concat([size,body,crc]);
}
function png(pixels){
 const width=12,height=5,header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const scan=Buffer.alloc((1+4*width)*height);
 for(let row=0;row<height;row++)Buffer.from(pixels.subarray(row*width*4,(row+1)*width*4)).copy(scan,row*(1+width*4)+1);
 return "data:image/png;base64,"+Buffer.concat([PNG_HEAD,chunk("IHDR",header),chunk("IDAT",deflateSync(scan)),chunk("IEND",Buffer.alloc(0))]).toString("base64");
}
const blank=new Uint8Array(12*5*4);
const white=new Uint8Array(blank.length).fill(255);
const dot=blank.slice();dot.set([7,59,92,255],4);
const stroke=blank.slice();for(let i=0;i<30;i++)stroke.set([7,59,92,255],i*4);
const signed=png(stroke);
const at="2026-12-09T13:45:00Z";
const samples=[{required_qty:3,delivered_qty:0},{required_qty:5,delivered_qty:2},{required_qty:7,delivered_qty:7}];
test("la firma de canvas y servidor coinciden: sin trazo, blanco y punto se rechazan",()=>{
 for(const p of [blank,white,dot]){
  assert.equal(hasDispatchCanvasInk(p),false);assert.throws(()=>readDispatchSignature(png(p)),DispatchSignatureError);
 }
 assert.equal(hasDispatchCanvasInk(stroke),true);
 assert.equal(readDispatchSignature(signed).mime,"png");
 assert.throws(()=>readDispatchSignature("data:image/png;base64,bm90LXBuZw=="),DispatchSignatureError);
});
test("una misma guía conserva cero, parcial y exacta; una guía por entregar muestra solicitado",()=>{
 assert.deepEqual(samples.map(line=>dispatchEvidenceQuantity(at,line)),[0,2,7]);
 assert.deepEqual(samples.map(line=>dispatchEvidenceQuantity(null,line)),[3,5,7]);
 assert.equal(dispatchEvidenceQuantity(at,{required_qty:"3",delivered_qty:"0"}),0);
 const code=p=>readFileSync(new URL("../src/"+p,import.meta.url),"utf8");
 assert.match(code("app/despachos/[id]/guia/page.tsx"),/dispatchEvidenceQuantity\(d.delivered_at,l\)/);
 assert.match(code("app/api/reports/deliveries-zip/route.ts"),/dispatchEvidenceQuantity\(d.delivered_at,l\)/);
});
test("el PDF real imprime 0, 2 y 7 en la columna de cantidad y rechaza firmas ausentes o inválidas",async()=>{
 const doc={guideNumber:"QA-0001",client:"QA",installation:"QA",deliveredAt:at,signature:signed,lines:samples.map((line,i)=>({product:"Línea QA "+i,quantity:dispatchEvidenceQuantity(at,line)}))};
 for(const bad of [null,png(blank),"data:image/jpeg;base64,/9j/2Q=="]){
  await assert.rejects(generarGuiaPdf({...doc,signature:bad}),DispatchSignatureError);
 }
 assert.ok((await generarGuiaPdf({...doc,deliveredAt:null,signature:null})).length>0);
 const parsed=await PDFDocument.load(await generarGuiaPdf(doc));
 const objects=parsed.context.enumerateIndirectObjects().map(([,o])=>o);
 assert.ok(objects.some(o=>o instanceof PDFRawStream&&String(o.dict.get(PDFName.of("Subtype")))==="/Image"&&String(o.dict.get(PDFName.of("Width")))==="12"&&String(o.dict.get(PDFName.of("Height")))==="5"));
 const streams=objects.filter(o=>o instanceof PDFRawStream&&!o.dict.has(PDFName.of("Subtype")));
 const operators=streams.map(x=>Buffer.from(decodePDFRawStream(x).decode()).toString("ascii")).join("\n");
 const shown=[...operators.matchAll(/1 0 0 1 579 [\d.]+ Tm\s*<([\da-f]+)> Tj/gi)].map(x=>Buffer.from(x[1],"hex").toString("ascii"));
 assert.deepEqual(shown,["0","2","7"]);
});
