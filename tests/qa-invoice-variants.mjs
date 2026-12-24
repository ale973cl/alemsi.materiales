import test from "node:test";
import assert from "node:assert/strict";
import {matchInvoiceLine,invoiceUnitNet,invoiceLineNet,resolveInvoiceHeaderAmounts,invoiceReadUnitNet,invoiceMoneyInput,parseInvoiceMoneyInput} from "../src/lib/invoice-reconciliation.ts";
const master=[
{id:"am",name:"PAÑO MICROFIBRA AMARILLO PROFESIONAL 38x38cm UN"},
{id:"az",name:"PAÑO MICROFIBRA AZUL  PROFESIONAL 38x38cm UN"},
{id:"ro",name:"PAÑO MICROFIBRA ROJO PROFESIONAL 38x38cm UN"},
{id:"ve",name:"PAÑO MICROFIBRA VERDE PROFESIONAL 38x38cm UN"},
{id:"ta",name:"TRAPERO MICROFIBRA AZUL  DE 50x70cm PREMIUM CON OJAL UN"},
{id:"tr",name:"TRAPERO MICROFIBRA ROJO DE 50x70cm PREMIUM CON OJAL UN"},
{id:"tv",name:"TRAPERO MICROFIBRA VERDE DE 50x70cm PREMIUM CON OJAL UN"},
{id:"bo",name:"Bolsa de basura 70 X 90 (10 unidades) Codigo Vanni: 2020301"}
];
const rows=[
["am","Paño microfibra profesional 38x38 cm amarillo",2,465],
["az","Paño microfibra profesional 38x38 cm azul",2,465],
["ro","Paño microfibra profesional 38x38 cm rojo",2,505],
["ve","Paño microfibra profesional 38x38 cm verde",2,510],
["ta","Trapero microfibra 50x70 cm premium con ojal azul",3,845],
["tr","Trapero microfibra 50x70 cm premium con ojal rojo",3,845],
["tv","Trapero microfibra 50x70 cm premium con ojal verde",3,1040],
["bo","Bolsa de basura 70 x 90 (10 unidades), código Vanni 2020301 (paquetes)",2,755]
];
for(const [id,description,quantity,price] of rows){
 test("Factura simulada concilia variante exacta "+id,()=>{
  const row={description,quantity,unit_net:price,line_net:quantity*price};
  assert.equal(matchInvoiceLine(row,master).item?.id,id);
  assert.equal(invoiceUnitNet(row),price);
 });
}
test("color ausente, tamaño errado, pack o código distinto no se adivinan",()=>{
 for(const description of ["Paño microfibra profesional 38x38 cm","Paño microfibra profesional 40x40 cm amarillo","Bolsa de basura 70 x 90 (20 unidades) código Vanni 2020301","Bolsa de basura 70 x 90 (10 unidades) código Vanni 2020302"])
 assert.equal(matchInvoiceLine({description},master).item,null);
});
test("duplicado equivalente es ambiguo aun cambiando orden de palabras",()=>assert.equal(matchInvoiceLine({description:rows[0][1]},[...master,{id:"duplicado",name:rows[0][1]}]).item,null));
test("código conocido no permite color, medida o cantidad por envase contradictorios",()=>{
 const items=[{id:"1",name:"Paño profesional azul 38x38cm",supplier_code:"X"}];
 for(const description of ["Paño profesional rojo 38x38 cm","Paño profesional azul 40x40 cm"])assert.equal(matchInvoiceLine({description,supplier_code:"X"},items).item,null);
 assert.equal(matchInvoiceLine({description:"Bolsa 20 unidades",supplier_code:"Y"},[{id:"2",name:"Bolsa 10 unidades",supplier_code:"Y"}]).item,null);
 assert.equal(matchInvoiceLine({description:"Paño profesional azul",supplier_code:"X"},items).item?.id,"1");
});
test("factura Winkler corregida conserva $845 en línea azul con OC cero y total positivo",()=>{
 const blue={quantity:3,unit_net:845,line_net:2535};
 assert.equal(invoiceUnitNet(blue),845);
 assert.equal(invoiceLineNet(blue),2535);
 const net=rows.slice(0,7).reduce((sum,[_id,_n,q,p])=>sum+q*p,0);
 assert.equal(net,12080);assert.equal(Math.round(net*.19),2295);assert.equal(net+Math.round(net*.19),14375);
});

test("lectura correcta conserva montos de factura corregida",()=>{
 const lines=rows.slice(0,7).map(([_id,description,quantity,unit_net])=>({description,quantity,unit_net,line_net:quantity*unit_net}));
 assert.deepEqual(resolveInvoiceHeaderAmounts({net:12080,vat:2295,total:14375,lines}),{net:12080,vat:2295,total:14375,needsReview:false});
});
test("cabecera OCR erróneamente en cero no se bloquea ni inventa IVA",()=>{
 const result=resolveInvoiceHeaderAmounts({net:0,vat:0,total:0,lines:[{quantity:3,unit_net:845,line_net:2535}]});
 assert.equal(result.net,2535);assert.ok(Number.isNaN(result.vat));assert.ok(Number.isNaN(result.total));assert.equal(result.needsReview,true);
});
test("si falta un valor de cabecera se calcula solo con los datos visibles",()=>{
 assert.deepEqual(resolveInvoiceHeaderAmounts({net:null,vat:2295,total:14375,lines:[{quantity:1,line_net:12080}]}),{net:12080,vat:2295,total:14375,needsReview:true});
 const unknown=resolveInvoiceHeaderAmounts({net:null,vat:null,total:null,lines:[{quantity:2}]});
 assert.ok(Number.isNaN(unknown.net));assert.ok(Number.isNaN(unknown.vat));assert.ok(Number.isNaN(unknown.total));
});
test("un precio no leído queda vacío y no se convierte en un cero facturado",()=>{
 assert.ok(Number.isNaN(invoiceReadUnitNet({quantity:1,unit_net:null,line_net:null})));
 assert.equal(invoiceMoneyInput(invoiceReadUnitNet({quantity:1})), "");
 assert.ok(Number.isNaN(parseInvoiceMoneyInput("")));
 assert.equal(invoiceReadUnitNet({quantity:1,line_net:0}),0);
});
