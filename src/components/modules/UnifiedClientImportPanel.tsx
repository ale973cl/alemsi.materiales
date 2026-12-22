"use client";

import {useMemo,useRef,useState} from "react";
import {confirmUnifiedClientCsv,previewUnifiedClientCsv,previewMaterialCoverage} from "@/app/client-unified-import-actions";
import type {UnifiedCsvRow,ExistingAdministrativeReview,InstallationContactReview} from "@/lib/client-unified-import";
import {directoryHref,clientHref} from "@/lib/installation-contact-status";

type Detail={row:number;level:"Cliente"|"Contrato"|"Instalación"|"Material";item:string;status:"NUEVO"|"EXISTE"|"CONFLICTO"|"DUPLICADO";reason?:string};
type Summary={rows:number;clientsNew:number;clientsExisting:number;contractsNew:number;contractsExisting:number;installationsNew:number;installationsExisting:number;assignmentsNew:number;assignmentsExisting:number;conflicts:number;duplicates:number;newTotal:number};

const TEMPLATE="/plantilla-cliente-contrato-instalacion.csv";
const CSV_HEADERS="cliente_nombre;cliente_rut;cliente_correo;cliente_telefono;contrato_nombre;contrato_codigo;presupuesto_neto_clp;instalacion_nombre;region;comuna;direccion;contacto_entrega;correo_entrega;periodicidad_contrato;ciudad;empresa_adjudicada;empresa_adjudicada_rut;cliente_region;cliente_ciudad;cliente_comuna;cliente_direccion;contrato_region;contrato_fecha_inicio;contrato_fecha_termino;ito_1_nombre;ito_1_rut;ito_1_telefono;ito_1_correo;ito_2_nombre;ito_2_rut;ito_2_telefono;ito_2_correo;instalacion_responsable_nombre;instalacion_responsable_rut;instalacion_responsable_telefono;instalacion_responsable_correo";

const PROMPT=`Eres extractor documental del sistema ALEMSI Materiales. Usa EXCLUSIVAMENTE los documentos adjuntos: contrato, bases administrativas, bases técnicas y anexos. No inventes información.

PROCESO 1 — CSV ADMINISTRATIVO PARA IMPORTACIÓN
Extrae únicamente cliente, contrato e instalaciones. NO extraigas materiales, cantidades de materiales, equivalencias de productos, máximos autorizados ni listas de insumos para el CSV: se configuran después en ALEMSI a partir del Maestro de Materiales, por contrato y luego instalación por instalación.

Entrega un archivo CSV UTF-8 con separador ; (punto y coma), exactamente con estas columnas y en este orden:
${CSV_HEADERS}

REGLAS DEL CSV
- Una fila por instalación de cada contrato; repite los datos de cliente y contrato en esas filas. Si no hay instalaciones documentadas, crea una fila con instalacion_nombre vacío.
- Solo datos explícitos en las bases, contrato firmado, resolución de adjudicación y anexos. Campos sin evidencia = celdas vacías; nunca inventar datos.
- CLIENTE: razón social, RUT, correo y teléfono centrales; cliente_region, cliente_ciudad, cliente_comuna y cliente_direccion corresponden únicamente a la casa matriz o dirección central documentada del mandante, no a las sucursales.
- ADJUDICACIÓN: extrae empresa_adjudicada y empresa_adjudicada_rut de la resolución de adjudicación o contrato. No confundas organismo licitante, oferente, proveedor mencionado ni adjudicatario. Si no existe evidencia de adjudicación, deja vacío para revisión.
- CONTRATO: región del servicio, código, inicio y término (AAAA-MM-DD), presupuesto mensual NETO exclusivamente de materiales autorizado; ITO/Hito 1 y 2 (nombre, RUT, teléfono, correo). No uses datos del contacto de recepción como datos de ITO.
- INSTALACIONES: identifica cada oficina con su propia región, comuna, ciudad, dirección y responsable permanente (nombre, RUT, teléfono y correo). contacto_entrega y correo_entrega son distintos del responsable permanente. Si falta un dato, no lo copies de la casa matriz.
- Usa el informe separado para citar la fuente y página de los datos encontrados y listar los faltantes por cliente, contrato e instalación.
- cliente_rut: solo si está documentado, conserva el dígito verificador.
- contrato_codigo: código/ID oficial, si está documentado.
- presupuesto_neto_clp: solo presupuesto MENSUAL NETO autorizado para materiales, verificable, sin símbolo de moneda ni puntos de miles. Nunca el monto total del servicio de aseo.
- periodicidad_contrato: frecuencia del CONTRATO cuando esté especificada; no confundir frecuencia de aseo con periodicidad de abastecimiento.
- Una sola fila por instalación, no repetirla por cada material.
- Los nombres de columnas no llevan tildes. Para el CONTENIDO, conserva español correcto y acentos en UTF-8; nunca entregues texto corrupto como "RegiÃ³n" o "SubsecretarÃ­a".
- Normaliza espacios, saltos de línea internos y caracteres Unicode; no modifiques nombres oficiales ni elimines tildes indiscriminadamente.
- Entrecomilla un campo si contiene punto y coma, comillas o saltos de línea; duplica las comillas internas según CSV.
- Sin tablas Markdown, delimitadores verticales |, encabezados decorativos, JSON ni bloques de código dentro del archivo.
- No incluyas comentarios o informes debajo de las filas del CSV.

PROCESO 2 — INFORME CONTRACTUAL SEPARADO, NO IMPORTABLE
Entrega un documento independiente titulado INFORME DE OBLIGACIONES DEL PROVEEDOR. Señala servicios exigidos, productos o materiales especificados en bases, cláusulas "o similar", cantidades expresamente documentadas, cobertura, dotación, turnos, frecuencias, seguridad, EPP, supervisión, entregables, plazos, multas y ambigüedades. Cita documento, cláusula y página cuando sea posible. No conviertas insumos exigidos en productos del Maestro ALEMSI y no afirmes equivalencias técnicas sin evidencia.

ENTREGA FINAL
1. Archivo CSV administrativo descargable (UTF-8; separador ;).
2. Informe de obligaciones independiente (texto o documento). Si la plataforma no puede adjuntar archivos, presenta ambos resultados claramente separados para guardarlos por separado. El informe JAMÁS forma parte del CSV.`;
const HEADER_ALIASES:Record<string,string[]> = {
 awarded_company:["empresa_adjudicada"],
 awarded_company_rut:["empresa_adjudicada_rut"],
 hq_region:["cliente_region"],
 hq_city:["cliente_ciudad"],
 hq_commune:["cliente_comuna"],
 hq_address:["cliente_direccion"],
 contract_region:["contrato_region"],
 contract_start:["contrato_fecha_inicio"],
 contract_end:["contrato_fecha_termino"],
 hito_1_name:["ito_1_nombre"],
 hito_1_rut:["ito_1_rut"],
 hito_1_phone:["ito_1_telefono"],
 hito_1_email:["ito_1_correo"],
 hito_2_name:["ito_2_nombre"],
 hito_2_rut:["ito_2_rut"],
 hito_2_phone:["ito_2_telefono"],
 hito_2_email:["ito_2_correo"],
 responsible_name:["instalacion_responsable_nombre"],
 responsible_rut:["instalacion_responsable_rut"],
 responsible_phone:["instalacion_responsable_telefono"],
 responsible_email:["instalacion_responsable_correo"],
 client_name:["cliente_nombre","cliente","nombre_cliente","razon_social","razon_social_cliente"],
 client_rut:["cliente_rut","rut","rut_cliente"],
 client_email:["cliente_correo","correo_cliente","email_cliente","correo","email"],
 client_phone:["cliente_telefono","telefono_cliente","fono_cliente","telefono"],
 contract_name:["contrato_nombre","contrato","nombre_contrato"],
 contract_code:["contrato_codigo","codigo_contrato","codigo"],
 contract_budget:["presupuesto_neto_clp","presupuesto_neto","presupuesto","flujo_economico"],
 contract_periodicity:["periodicidad_contrato","periodicidad"],
 installation_name:["instalacion_nombre","instalacion","dependencia"],
 region:["region"],
 commune:["comuna"],
 city:["ciudad"],
 address:["direccion","direccion_instalacion"],
 delivery_contact:["contacto_entrega","contacto_de_entrega","contacto_recepcion"],
 delivery_email:["correo_entrega","email_entrega","correo_contacto"],
 material_code:["material_codigo","codigo_material"],
 material_name:["material_nombre","material","producto","nombre_material"],
 material_presentation:["material_presentacion","presentacion"],
 quantity:["cantidad_asignada","cantidad","cantidad_maxima","cantidad_maxima_instalacion"],
 unit:["unidad"],
 quantity_scope:["alcance_cantidad","alcance"],
};

const normHeader=(v:string)=>String(v||"").replace(/^\uFEFF/,"").trim().toLocaleLowerCase("es-CL").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g,"_");
const text=(v:unknown)=>String(v??"").trim();

function parseCsv(content:string,delimiter:string){
 const rows:string[][]=[];
 let row:string[]=[],value="",quoted=false;
 for(let i=0;i<content.length;i++){
  const ch=content[i];
  if(quoted){
   if(ch==='"'){if(content[i+1]==='"'){value+='"';i++;}else quoted=false;}
   else value+=ch;
  }else if(ch==='"')quoted=true;
  else if(ch===delimiter){row.push(value.trim());value="";}
  else if(ch==="\n"){row.push(value.trim());rows.push(row);row=[];value="";}
  else if(ch!=="\r")value+=ch;
 }
 if(value||row.length){row.push(value.trim());rows.push(row);}
 return rows.filter(r=>r.some(v=>v.trim()));
}

export default function UnifiedClientImportPanel(){
 const inputRef=useRef<HTMLInputElement|null>(null);
 const guideRef=useRef<HTMLDivElement|null>(null);
 const [rows,setRows]=useState<UnifiedCsvRow[]>([]);
 const [materialText,setMaterialText]=useState("");
 const [coverage,setCoverage]=useState<Awaited<ReturnType<typeof previewMaterialCoverage>>|null>(null);
 async function checkMaterials(){
  setBusy(true);setMessage("");setCoverage(null);
  try{
   const requested=materialText.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(requested=>({requested}));
   const result=await previewMaterialCoverage(requested);
   setCoverage(result);
   setMessage("Cobertura consultada en Maestro ALEMSI. Ningún producto ni asignación se ha guardado.");
  }catch(error:any){setMessage(error?.message||"No se pudo consultar el maestro");}
  finally{setBusy(false);}
 }

 const [preview,setPreview]=useState<{summary:Summary;details:Detail[]}|null>(null);
 const [summary,setSummary]=useState<Summary|null>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [fileName,setFileName]=useState("");
 const [showPrompt,setShowPrompt]=useState(false);
 const [showGuide,setShowGuide]=useState(false);
 const [onlyConflicts,setOnlyConflicts]=useState(false);
 const [existingReview,setExistingReview]=useState<ExistingAdministrativeReview[]>([]);
 const [contactsPending,setContactsPending]=useState<InstallationContactReview[]>([]);
 const [adminIssues,setAdminIssues]=useState<Array<{row:number;level:string;item:string;reason:string}>>([]);
 const [centers,setCenters]=useState<Array<{id:string;name:string;rut:string}>>([]);
 const [editingRow,setEditingRow]=useState<number|null>(null);
 const [draft,setDraft]=useState<Partial<UnifiedCsvRow>>({});

 const clientFields:Array<[keyof UnifiedCsvRow,string]>=[["client_name","Cliente"],["client_rut","RUT"],["client_email","Correo central"],["client_phone","Teléfono central"],["awarded_company","Empresa adjudicada"],["awarded_company_rut","RUT empresa adjudicada"],["hq_region","Región casa matriz"],["hq_city","Ciudad casa matriz"],["hq_commune","Comuna casa matriz"],["hq_address","Dirección casa matriz"]];
 const contractFields:Array<[keyof UnifiedCsvRow,string]>=[["contract_name","Contrato"],["contract_code","Código contrato"],["contract_budget","Presupuesto mensual materiales (neto)"],["contract_periodicity","Periodicidad abastecimiento"],["contract_region","Región contrato"],["contract_start","Fecha inicio contrato"],["contract_end","Fecha término contrato"],["hito_1_name","ITO/Hito 1 nombre"],["hito_1_rut","ITO/Hito 1 RUT"],["hito_1_phone","ITO/Hito 1 teléfono"],["hito_1_email","ITO/Hito 1 correo"],["hito_2_name","ITO/Hito 2 nombre"],["hito_2_rut","ITO/Hito 2 RUT"],["hito_2_phone","ITO/Hito 2 teléfono"],["hito_2_email","ITO/Hito 2 correo"]];
 const installationFields:Array<[keyof UnifiedCsvRow,string]>=[["installation_name","Instalación"],["region","Región"],["commune","Comuna"],["city","Ciudad"],["address","Dirección"],["delivery_contact","Contacto entrega"],["delivery_email","Correo entrega"],["responsible_name","Responsable instalación nombre"],["responsible_rut","Responsable instalación RUT"],["responsible_phone","Responsable instalación teléfono"],["responsible_email","Responsable instalación correo"]];
 const groups=[["Cliente y casa matriz",clientFields],["Contrato e ITO",contractFields],["Instalación",installationFields]] as const;

 async function recheck(next:UnifiedCsvRow[],feedback:string){
  setBusy(true);setMessage("");
  try{
   if(!next.length){setRows([]);setPreview(null);setSummary(null);setAdminIssues([]);setExistingReview([]);setContactsPending([]);setEditingRow(null);setMessage("No quedan filas para importar.");return;}
   const result=await previewUnifiedClientCsv(next);
   setRows(next);setPreview({summary:result.summary,details:result.details as Detail[]});setSummary(result.summary);setAdminIssues(result.adminIssues);setCenters(result.centers);setExistingReview(result.existingReview);setContactsPending(result.installationContactsPending);
   setEditingRow(null);setDraft({});setMessage(feedback);
  }catch(error:any){setMessage(error?.message||"No se pudo validar la modificación");}
  finally{setBusy(false);}
 }
 const editRow=(number:number)=>{
  const current=rows.find(r=>r.row===number);
  if(!current)return;
  setEditingRow(number);setDraft({...current});
 };

 const saveEdited=()=>{
  const original=rows.find(r=>r.row===editingRow);if(!original)return;
  const rut=(v:unknown)=>String(v??"").replace(/[^0-9kK]/g,"").toUpperCase();
  const norm=(v:unknown)=>String(v??"").trim().toLocaleLowerCase("es-CL");
  const changes=(fields:Array<[keyof UnifiedCsvRow,string]>)=>Object.fromEntries(fields.filter(([key])=>String(draft[key]??"")!==String(original[key]??"")).map(([key])=>[key,draft[key]??""]));
  const sharedClient=changes(clientFields),sharedContract=changes(contractFields);
  void recheck(rows.map(r=>{
   if(r.row===editingRow)return {...r,...draft,row:r.row};
   if(rut(r.client_rut)!==rut(original.client_rut))return r;
   const sameContract=original.contract_code?norm(r.contract_code)===norm(original.contract_code):norm(r.contract_name)===norm(original.contract_name)&&!r.contract_code;
   return {...r,...sharedClient,...(sameContract?sharedContract:{})};
  }),"Datos corregidos y validados. Se actualizaron las filas relacionadas dentro del archivo; nada se ha guardado en la base.");
 };
 const discardRow=(number:number)=>{if(window.confirm(`Descartar la fila ${number} de esta importación? No elimina registros existentes.`))void recheck(rows.filter(r=>r.row!==number),"Fila descartada únicamente de esta importación. Vista previa recalculada.");};


 const reset=()=>{setAdminIssues([]);setExistingReview([]);setContactsPending([]);setCenters([]);setRows([]);setPreview(null);setSummary(null);setMessage("");setFileName("");setOnlyConflicts(false);setEditingRow(null);setDraft({});if(inputRef.current)inputRef.current.value="";};

 const copyPrompt=async()=>{
  try{
   await navigator.clipboard.writeText(PROMPT);
   setMessage("Prompt completo copiado. Pégalo en Meta AI, Gemini o ChatGPT junto con el contrato.");
  }catch{
   const helper=document.createElement("textarea");
   helper.value=PROMPT;helper.style.position="fixed";helper.style.opacity="0";document.body.appendChild(helper);helper.select();
   const ok=document.execCommand("copy");helper.remove();
   setMessage(ok?"Prompt completo copiado. Pégalo en Meta AI, Gemini o ChatGPT junto con el contrato.":"No se pudo copiar automáticamente. Abre «Ver prompt» y cópialo manualmente.");
  }
 };

 async function loadFile(file:File){
  setBusy(true);setMessage("");setPreview(null);setSummary(null);setAdminIssues([]);setExistingReview([]);setContactsPending([]);setEditingRow(null);setDraft({});
  try{
   if(file.size>4_000_000)throw new Error("El CSV supera el máximo de 4 MB");
   const content=(await file.text()).replace(/^\uFEFF/,"");
   const firstLine=content.split(/\r?\n/)[0]||"";
   const delimiter=firstLine.includes(";")?";":firstLine.includes(",")?",":"";
   if(!delimiter)throw new Error("El CSV debe usar punto y coma (;) como separador");
   const parsed=parseCsv(content,delimiter);
   if(parsed.length<2)throw new Error("El CSV no contiene filas de datos");
   const headers=parsed[0].map(normHeader);
   const indexFor=(key:string)=>{
    for(const alias of HEADER_ALIASES[key]||[]){const at=headers.indexOf(alias);if(at>=0)return at;}
    return -1;
   };
   const required:Array<[string,string]>=[["client_name","cliente_nombre"],["client_rut","cliente_rut"],["contract_name","contrato_nombre"]];
   for(const [key,label] of required)if(indexFor(key)<0)throw new Error(`Falta la columna obligatoria ${label}`);
   const keys=Object.keys(HEADER_ALIASES);
   const parsedRows:UnifiedCsvRow[]=parsed.slice(1).map((values,index)=>{
    const row:Record<string,string>={};
    for(const key of keys){const at=indexFor(key);if(at>=0)row[key]=text(values[at]);}
    return{...row,row:index+2} as UnifiedCsvRow;
   }).filter(r=>text(r.client_name)||text(r.client_rut)||text(r.contract_name));
   if(!parsedRows.length)throw new Error("No se encontraron filas con datos de cliente, RUT o contrato");
   if(parsedRows.length>2000)throw new Error("El CSV supera el máximo de 2.000 filas");
   setRows(parsedRows);setFileName(file.name);
   const result=await previewUnifiedClientCsv(parsedRows);
   setPreview({summary:result.summary,details:result.details as Detail[]});
   setSummary(result.summary);setAdminIssues(result.adminIssues);setCenters(result.centers);setExistingReview(result.existingReview);setContactsPending(result.installationContactsPending);
  }catch(error:any){setMessage(error?.message||"No se pudo analizar el CSV");}
  finally{setBusy(false);}
 }

 async function confirm(){
  if(!rows.length||!preview)return;
  setBusy(true);setMessage("");
  try{
   const result=await confirmUnifiedClientCsv(rows,fileName);
   setMessage(result.message);
   setSummary(result.summary);setAdminIssues([]);setExistingReview([]);setContactsPending([]);
   setPreview(null);
   window.setTimeout(()=>window.location.reload(),1600);
  }catch(error:any){setMessage(error?.message||"No se pudo confirmar la importación");}
  finally{setBusy(false);}
 }

 function printGuide(){
  const previous=document.title;
  document.title="ALEMSI_Guia_Importacion_CSV";
  window.setTimeout(()=>{window.print();document.title=previous;},60);
 }

 const visible=useMemo(()=>{
  if(!preview)return[];
  return onlyConflicts?preview.details.filter(d=>d.status==="CONFLICTO"||d.status==="DUPLICADO"):preview.details;
 },[preview,onlyConflicts]);

 return <div className="unifiedImport">
  <style dangerouslySetInnerHTML={{__html:`
   .unifiedExistingGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:8px}.unifiedExistingGrid article{border:1px solid #d7e4eb;border-radius:9px;padding:10px;min-width:0;background:#fff;display:grid;gap:6px}.unifiedExistingGrid header{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.unifiedExistingGrid header div,.unifiedExistingValues>div{display:grid;gap:3px;min-width:0;overflow-wrap:anywhere}.unifiedExistingGrid small{color:#526578;font-size:11px}.unifiedExistingValues{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px}.unifiedExistingGrid a{font-size:13px;color:#0b5b55;font-weight:700}.unifiedExistingGrid .CONFLICTO{color:#99401d;font-size:12px}
  .unifiedImport{margin:12px 0;padding:16px;border:1px solid #9bcac2;border-radius:14px;background:#f6fbfa}
   .unifiedHead{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;flex-wrap:wrap}
   .unifiedHead h3{margin:0;color:#0b2f4a}.unifiedHead p{margin:5px 0 0;color:#557084;max-width:760px}
   .unifiedToolbar{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin:13px 0}
   .unifiedToolbar .fileBtn,.unifiedToolbar a,.unifiedToolbar button{display:inline-flex;align-items:center;min-height:38px;padding:0 12px;border:1px solid #0b2f4a;border-radius:9px;background:#fff;color:#0b2f4a;font-weight:800;text-decoration:none;cursor:pointer}
   .unifiedToolbar .fileBtn{background:#0b2f4a;color:#fff}
   .unifiedToolbar .fileBtn input{display:none}
   .unifiedChips{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
   .unifiedChips span{padding:7px 10px;border-radius:999px;background:#eef5f8;font-size:12px;font-weight:800;color:#173650}
   .unifiedChips .ok{background:#e4f5f1;color:#07594f}.unifiedChips .warn{background:#fff3d9;color:#7a5410}.unifiedChips .bad{background:#fde8e8;color:#8a1f1f}
   .unifiedTable{max-height:360px;overflow:auto;border:1px solid #d7e4eb;border-radius:10px;background:#fff}
   .unifiedTable table{width:100%;border-collapse:collapse;font-size:12px}
   .unifiedTable th,.unifiedTable td{padding:8px 10px;border-bottom:1px solid #edf2f5;text-align:left;vertical-align:top}
   .unifiedTable th{position:sticky;top:0;background:#f4f8fa;z-index:1}
   .unifiedTable tr.conflict td{background:#fff5f5}.unifiedTable tr.duplicate td{background:#fffaf0}
   .unifiedTable .tag{font-weight:900}.unifiedTable .tag.NUEVO{color:#07594f}.unifiedTable .tag.EXISTE{color:#245c72}.unifiedTable .tag.CONFLICTO{color:#a11d1d}.unifiedTable .tag.DUPLICADO{color:#8a5b00}
   .unifiedActions{display:flex;gap:9px;flex-wrap:wrap;margin-top:13px;align-items:center}
   .unifiedActions button{padding:10px 15px;border-radius:9px;border:1px solid #0b2f4a;background:#0b2f4a;color:#fff;font-weight:800}
   .unifiedActions button.secondary{background:#fff;color:#0b2f4a}
   .unifiedActions button:disabled{opacity:.55;cursor:not-allowed}
   .unifiedPrompt{width:100%;min-height:210px;margin-top:10px;padding:10px;border:1px solid #c8dce8;border-radius:10px;font:12px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;background:#fff;color:#173650}
   .unifiedGuide{margin-top:16px;padding:16px;border:1px solid #c8dce8;border-radius:12px;background:#fff}
   .unifiedGuide h4{margin:0 0 8px;color:#0b2f4a}.unifiedGuide ol{padding-left:22px;line-height:1.65}.unifiedGuide li{margin-bottom:7px}
   .unifiedGuide .noteLine{padding:9px 11px;border-radius:9px;background:#eef7f8;color:#173650}
   @media print{body *{visibility:hidden}.unifiedGuide,.unifiedGuide *{visibility:visible}.unifiedGuide{position:absolute;left:0;top:0;width:100%;border:0}}
  `}}/>
  <div className="unifiedHead">
   <div><h3>Importar cliente, contratos e instalaciones</h3><p>Importación administrativa CSV. Sin cambios hasta confirmar.</p></div>
   <button type="button" onClick={()=>void copyPrompt()}>Copiar prompt para IA</button>
  </div>
  <div className="unifiedToolbar">
   <label className="fileBtn">{busy?"Procesando…":"Seleccionar CSV único"}<input ref={inputRef} type="file" accept=".csv,text/csv" onChange={e=>{const file=e.target.files?.[0];if(file)void loadFile(file);}}/></label>
   <a href={TEMPLATE} download>Descargar plantilla CSV</a>
   <button type="button" onClick={()=>setShowPrompt(v=>!v)}>{showPrompt?"Ocultar prompt":"Ver prompt"}</button>
   <button type="button" onClick={()=>{setShowGuide(true);window.setTimeout(()=>guideRef.current?.scrollIntoView({behavior:"smooth"}),50);}}>Guía de uso</button>
  </div>
  <details><summary>Formato CSV</summary><p>UTF-8 · separador punto y coma · 36 columnas administrativas. Se admiten CSV anteriores; completa los datos faltantes en la revisión. Se ignoran materiales y cantidades de formatos históricos. Una carga idéntica no duplica registros.</p></details>
  <section className="unifiedGuide" aria-label="Cobertura del Maestro de Materiales">
   <h4>Consultar cobertura de materiales existentes</h4>
   <p>Una línea por material solicitado en las bases. El análisis no crea productos ni asigna materiales. Sin coincidencias, no hay preselección.</p>
   <textarea className="unifiedPrompt" value={materialText} onChange={e=>{setMaterialText(e.target.value);setCoverage(null);}} placeholder={"Poett\\nLimpiavidrios"} aria-label="Materiales solicitados" />
   <div className="unifiedActions"><button type="button" disabled={busy||!materialText.trim()} onClick={()=>void checkMaterials()}>Consultar Maestro ALEMSI</button></div>
   {coverage&&<><p>Productos consultados: {coverage.catalogCount}. Coincidencias: {coverage.coverage.filter(x=>x.status==="COINCIDENCIA").length}. Revisión: {coverage.coverage.filter(x=>x.status==="REVISION").length}. No atendidos: {coverage.coverage.filter(x=>x.status==="NO_ATENDIDO").length}.</p>
    <div className="unifiedTable"><table><thead><tr><th>Solicitado</th><th>Resultado</th><th>Producto existente</th><th>Justificación</th></tr></thead><tbody>
    {coverage.coverage.map((x,i)=><tr key={i}><td>{x.requested}</td><td>{x.status}</td><td>{x.materialName||"Sin preselección"}</td><td>{x.reason}</td></tr>)}
    </tbody></table></div></>}
  </section>
  {showPrompt&&<textarea className="unifiedPrompt" readOnly value={PROMPT} onFocus={e=>e.currentTarget.select()} aria-label="Prompt completo para IA"/>}
  {message&&<p className="note">{message}</p>}
  {summary&&<div className="unifiedChips">
   <span>{summary.rows} filas</span>
   <span className="ok">+{summary.clientsNew} clientes</span>
   <span className="ok">+{summary.contractsNew} contratos</span>
   <span className="ok">+{summary.installationsNew} instalaciones</span>
   
   <span>{summary.clientsExisting+summary.contractsExisting+summary.installationsExisting} existentes</span>
   <span className={summary.conflicts?"bad":""}>{summary.conflicts} conflictos</span>
   <span className={summary.duplicates?"warn":""}>{summary.duplicates} duplicadas</span>
  </div>}
  {preview&&<>
   <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap",margin:"4px 0 8px"}}>
    <b>{fileName||"Vista previa"}</b>
    <label style={{display:"flex",gap:7,alignItems:"center",fontWeight:700}}><input type="checkbox" checked={onlyConflicts} onChange={e=>setOnlyConflicts(e.target.checked)}/>Ver solo conflictos y duplicadas</label>
   </div>


   {contactsPending.length>0&&<section className="unifiedGuide" aria-label="Contactos de instalación por completar"><h4>Instalaciones con contacto por completar ({contactsPending.length})</h4><p>Los datos del responsable documentados para instalaciones nuevas se guardan automáticamente en su ficha. Si no están en la licitación, puedes completarlos ahora o desde el directorio después. Las fichas existentes no se sobrescriben.</p><div className="unifiedExistingGrid">{contactsPending.map(x=><article key={x.key}><header><div><small>{x.client} · {x.contract}</small><b>{x.name}</b></div><span className="tag CONFLICTO">Por completar</span></header><p><b>Falta:</b> {x.missing.join(", ")}</p>{x.documented.length>0&&<p>Dato en el documento para revisar: {x.documented.join(", ")}</p>}{x.clientId&&x.installationId?<a href={directoryHref(x.clientId,x.installationId)}>Abrir contacto de esta instalación →</a>:x.row!==undefined?<button type="button" onClick={()=>editRow(x.row!)}>Completar fila</button>:<small>Completar en el directorio una vez creada.</small>}</article>)}</div></section>}
   {existingReview.length>0&&<section className="unifiedGuide" aria-label="Comparación con registros existentes">
   <h4>Datos de registros existentes por revisar ({existingReview.length})</h4>
   <p>Estos datos no se sobrescriben en la importación. Compara lo documentado con lo guardado y corrige la ficha desde Clientes o Directorio de instalaciones si corresponde.</p>
   <div className="unifiedExistingGrid">{existingReview.map((x,i)=><article key={i}><header><div><small>{x.level} · {x.item}</small><b>{x.field}</b></div><span className="tag CONFLICTO">{x.status==="FALTANTE"?"Por completar":"Revisar diferencia"}</span></header><div className="unifiedExistingValues"><div><small>Guardado</small><span>{x.stored||"Sin dato"}</span></div><div><small>Documento</small><span>{x.incoming}</span></div></div><a href={x.level==="Instalación"&&x.field.startsWith("Responsable ·")?directoryHref(x.clientId,x.id):clientHref(x.clientId)}>{x.level==="Instalación"&&x.field.startsWith("Responsable ·")?"Abrir contacto de instalación →":"Abrir ficha del cliente →"}</a></article>)}</div>
   </section>}
   {adminIssues.length>0&&<section className="unifiedGuide" aria-label="Datos administrativos pendientes"><h4>Datos por revisar antes de confirmar</h4>{adminIssues.map((x,i)=><p key={i}><b>{x.level}: {x.item}</b> · {x.reason} <button type="button" onClick={()=>editRow(x.row)}>Corregir</button></p>)}</section>}
   <section className="unifiedGuide" aria-label="Datos extraídos"><h4>Revisar datos extraídos</h4>
    {rows.map((r,i)=><details key={r.row??i} style={{borderBottom:"1px solid #d7e4eb",padding:"9px 0"}}><summary>{r.client_name} · {r.installation_name||r.contract_name||"Sin instalación"} <span style={{color:"#557084"}}>Fila {r.row}</span></summary>
    {groups.map(([title,fields])=><div key={title} style={{margin:"8px 0"}}><b>{title}</b><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:5,fontSize:12}}>{fields.map(([key,label])=><span key={key}><b>{label}:</b> {String(r[key]??"").trim()||"Sin dato"}</span>)}</div></div>)}
    <button type="button" disabled={busy} onClick={()=>editRow(r.row??i+2)}>Completar / corregir</button></details>)}
   </section>
   {editingRow!==null&&<section className="unifiedGuide" aria-label="Editar fila del CSV">
    <h4>Corregir fila {editingRow}</h4>
    

    {groups.map(([title,fields])=><fieldset key={title} style={{border:"1px solid #d7e4eb",borderRadius:8,marginBottom:10}}><legend>{title}</legend>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:8}}>
     {fields.map(([key,label])=><label key={String(key)} style={{display:"grid",gap:3,fontSize:12}}>{label}
     {key==="awarded_company"?<select value={String(draft.awarded_company??"")} disabled={busy} onChange={e=>{const selected=centers.find(c=>c.name===e.target.value);setDraft(old=>({...old,awarded_company:e.target.value,awarded_company_rut:selected?.rut||""}));}}><option value="">Selecciona empresa adjudicada</option>{draft.awarded_company&&!centers.some(c=>c.name===draft.awarded_company)&&<option value={draft.awarded_company}>{draft.awarded_company} (revisar)</option>}{centers.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}</select>:<input value={String(draft[key]??"")} onChange={e=>setDraft(old=>({...old,[key]:e.target.value}))} disabled={busy}/>}
     </label>)}
    </div></fieldset>)}
    <div className="unifiedActions"><button type="button" disabled={busy} onClick={saveEdited}>Guardar corrección y validar</button><button type="button" className="secondary" onClick={()=>{setEditingRow(null);setDraft({});}}>Cancelar edición</button></div>
   </section>}
   <div className="unifiedTable"><table><thead><tr><th>Fila</th><th>Nivel</th><th>Elemento</th><th>Resultado</th><th>Detalle</th><th>Resolver</th></tr></thead><tbody>
    {visible.map((d,index)=><tr key={`${d.row}-${d.level}-${d.item}-${d.status}-${index}`} className={d.status==="CONFLICTO"?"conflict":d.status==="DUPLICADO"?"duplicate":""}><td>{d.row}</td><td>{d.level}</td><td>{d.item}</td><td className={`tag ${d.status}`}>{d.status}</td><td>{d.reason||"—"}</td><td>{(d.status==="CONFLICTO"||d.status==="DUPLICADO")&&<div style={{display:"flex",gap:5}}><button type="button" disabled={busy} onClick={()=>editRow(d.row)}>Editar</button><button type="button" disabled={busy} onClick={()=>discardRow(d.row)}>Descartar</button></div>}</td></tr>)}
   </tbody></table></div>
   {visible.length===0&&<p className="note">No hay conflictos ni duplicados en este archivo.</p>}
   {summary&&(summary.conflicts>0||summary.duplicates>0)&&<p className="warning"><b>Resuelve los registros problemáticos aquí mismo:</b> Editar y revalidar o Descartar fila. Puedes confirmar los registros nuevos válidos sin modificar los existentes.</p>}
   <div className="unifiedActions">
    <button type="button" disabled={busy||!summary||summary.newTotal===0||adminIssues.length>0} onClick={()=>void confirm()}>{busy?"Confirmando…":summary&&summary.newTotal>0?`Confirmar importación (${summary.newTotal} nuevos)`:"Sin registros nuevos"}</button>
    <button type="button" className="secondary" disabled={busy} onClick={reset}>Cancelar</button>
   </div>
  </>}
  {showGuide&&<div className="unifiedGuide" ref={guideRef}>
   <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap"}}>
    <h4>Guía de uso — Importación única</h4>
    <span><button type="button" onClick={printGuide}>Imprimir / Guardar PDF</button> <button type="button" onClick={()=>setShowGuide(false)}>Cerrar guía</button></span>
   </div>
   <ol>
    <li><b>Descarga la plantilla.</b> Usa «Descargar plantilla CSV». No cambies los nombres ni el orden de las columnas.</li>
    <li><b>Copia el prompt.</b> Pulsa «Copiar prompt para IA». El texto completo queda en el portapapeles, sin recortes.</li>
    <li><b>Entrega contrato y prompt a la IA.</b> Adjunta el contrato, bases o anexos en Meta AI, Gemini o ChatGPT y pega el prompt. La IA debe extraer solo lo documentado.</li>
    <li><b>Guarda el CSV.</b> Guarda únicamente el bloque CSV en un archivo UTF-8 con separador «;». No incluyas la sección AMBIGÜEDADES dentro del archivo.</li>
    <li><b>Carga el archivo en ALEMSI.</b> Pulsa «Seleccionar CSV único». El sistema valida RUT, columnas y relaciones antes de mostrar la vista previa.</li>
    <li><b>Interpreta la vista previa.</b> NUEVO se creará; EXISTE se conservará; CONFLICTO requiere revisión; DUPLICADO aparece repetido en el archivo y se procesa una sola vez.</li>
    <li><b>Revisa conflictos.</b> Usa Editar para corregir y revalidar, o Descartar para omitir solo la fila problemática; el resto sigue disponible. No se sobrescriben registros existentes.</li>
    <li><b>Confirma una sola vez.</b> Pulsa «Confirmar importación». Si una operación falla, el sistema revierte los registros creados en esa ejecución. Reimportar el mismo archivo no genera duplicados.</li>
   </ol>
   <p className="noteLine"><b>Materiales:</b> no se importan desde el CSV. Se seleccionan luego desde el Maestro de ALEMSI en la plantilla contractual y se configuran máximos autorizados por instalación. El informe de obligaciones contractuales es un documento separado.</p>
   
  </div>}
 </div>;
}
