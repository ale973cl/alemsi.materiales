import JSZip from "jszip";
import type {CountRow,CountLoss} from "./inventory-count-report";

const header=["Código de conteo","Código proveedor","Material","Familia","Presentación","Unidad","Stock sistema","Encontrado","Vencidos","Dañados","Otra merma","Motivo","Toma"];
const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRel="http://schemas.openxmlformats.org/package/2006/relationships";
const xmlHead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=(s:unknown)=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]!));
const normalize=(s:string)=>s.trim().toUpperCase();
export function codesForInventory(rows:CountRow[]){
 const totals=new Map<string,number>();
 for(const r of rows){const c=normalize(r.code||"");if(c)totals.set(c,(totals.get(c)||0)+1);}
 return new Map(rows.map(r=>{const c=normalize(r.code||"");return [c&&totals.get(c)===1&&!c.startsWith("MAT-UUID:")?c:"MAT-UUID:"+r.id.toUpperCase(),r];}));
}

export async function exportInventoryCountXlsx(task:string,rows:CountRow[],values:Record<string,string>={},losses:Record<string,Partial<CountLoss>>={}){
 const body=[header,...Array.from(codesForInventory(rows)).map(([key,r])=>{
  const l=losses[r.id]??r.losses??{};
  return [key,r.code,r.name,r.family,r.presentation,r.unit,r.snapshot.stock,values[r.id]??r.counted??"",l.expired??"",l.damaged??"",l.other??"",l.note??"",task];
 })];
 const zip=new JSZip();
 zip.file("[Content_Types].xml",xmlHead+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
 zip.file("_rels/.rels",xmlHead+'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
 zip.file("xl/_rels/workbook.xml.rels",xmlHead+'<Relationships xmlns="'+packageRel+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
 zip.file("xl/workbook.xml",xmlHead+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="Toma física" sheetId="1" r:id="rId1"/></sheets></workbook>');
 const lines=body.map((line,i)=>'<row r="'+(i+1)+'">'+line.map((v,j)=>{
  const address=String.fromCharCode(65+j)+(i+1);
  if(v==="")return "";
  return typeof v==="number" || (i>0&&j>=7&&j<=10&&/^\d+$/.test(String(v)))
  ? '<c r="'+address+'"><v>'+esc(v)+'</v></c>'
  : '<c r="'+address+'" t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>';
 }).join("")+'</row>').join("");
 zip.file("xl/worksheets/sheet1.xml",xmlHead+'<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="2" width="24" customWidth="1"/><col min="3" max="3" width="35" customWidth="1"/><col min="4" max="11" width="17" customWidth="1"/><col min="12" max="13" width="38" customWidth="1"/></cols><sheetData>'+lines+'</sheetData></worksheet>');
 return zip.generateAsync({type:"uint8array",compression:"DEFLATE"});
}

function readNumber(raw:string,label:string,code:string){
 if(!/^\d+$/.test(raw.trim())||Number(raw)>1_000_000_000)throw Error(code+": "+label+" debe ser un número entero mayor o igual a cero.");
 return Number(raw);
}
function cells(parent:Element|Document,tag:string){return Array.from(parent.getElementsByTagNameNS(main,tag));}
function getXml(s:string){
 if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error("Excel inválido.");
 const x=new DOMParser().parseFromString(s,"application/xml");
 if(x.getElementsByTagName("parsererror").length)throw Error("Excel inválido.");
 return x;
}
export async function importInventoryCountXlsx(file:File,task:string,rows:CountRow[]){
 if(!/\.xlsx$/i.test(file.name)||file.size>4*1024*1024)throw Error("Selecciona el Excel .xlsx de esta toma (máximo 4 MB).");
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 const read=async(path:string)=>{const entry=zip.file(path);if(!entry)return null;const raw=await entry.async("string");if(raw.length>12_000_000)throw Error("Planilla demasiado grande.");return getXml(raw);};
 const sheet=await read("xl/worksheets/sheet1.xml"), strings=await read("xl/sharedStrings.xml");
 if(!sheet)throw Error("No se encontró la planilla de conteo.");
 const shared=strings?cells(strings,"si").map(si=>cells(si,"t").map(t=>t.textContent??"").join("")):[];
 const data=cells(sheet,"row").filter(r=>cells(r,"c").length);
 const x=(row:Element,col:string)=>cells(row,"c").find(c=>c.getAttribute("r")?.match(/^[A-Z]+/)?.[0]===col);
 const value=(row:Element,col:string)=>{
  const c=x(row,col);if(!c)return "";
  if(cells(c,"f").length)throw Error("No se admiten fórmulas en los datos de la toma.");
  if(c.getAttribute("t")==="inlineStr")return cells(c,"t").map(t=>t.textContent??"").join("");
  const v=cells(c,"v")[0]?.textContent??"";
  return c.getAttribute("t")==="s"?shared[Number(v)]??"":v;
 };
 if(!data.length||header.some((h,i)=>value(data[0],String.fromCharCode(65+i))!==h))throw Error("Los encabezados no coinciden con la plantilla de Toma Física.");
 const index=codesForInventory(rows), seen=new Set<string>();
 const values:Record<string,string>={},losses:Record<string,Partial<CountLoss>>={};
 for(const row of data.slice(1)){
  const key=normalize(value(row,"A"));
  if(!key&&["H","I","J","K","L","M"].every(c=>!value(row,c).trim()))continue;
  const item=index.get(key);
  if(!item)throw Error("Código fuera de esta toma: "+(key||"(vacío)"));
  if(seen.has(key))throw Error("Código repetido: "+key);
  if(value(row,"M")!==task)throw Error("La planilla corresponde a otra toma.");
  seen.add(key);
  const found=value(row,"H").trim(), note=value(row,"L").trim();
  if(note.length>500)throw Error(key+": el motivo no puede superar 500 caracteres.");
  const loss:Partial<CountLoss>={};
  for(const [col,k,label] of [["I","expired","Vencidos"],["J","damaged","Dañados"],["K","other","Otra merma"]] as const){
   const n=value(row,col).trim();if(n)loss[k]=readNumber(n,label,key);
  }
  if(note)loss.note=note;
  if(found){const n=readNumber(found,"Encontrado",key);values[item.id]=String(n);if((loss.expired??0)+(loss.damaged??0)+(loss.other??0)>n)throw Error(key+": la merma supera lo encontrado.");}
  if(Object.keys(loss).length)losses[item.id]=loss;
 }
 if(seen.size!==index.size)throw Error("Faltan materiales de esta toma. Usa la plantilla completa; puedes dejar cantidades sin llenar.");
 if(!Object.keys(values).length&&!Object.keys(losses).length)throw Error("La planilla no tiene cantidades ni mermas para cargar.");
 return {values,losses};
}
