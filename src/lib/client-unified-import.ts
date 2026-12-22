/**
 * Planificación y ejecución de la importación única de cliente, contratos,
 * instalaciones y materiales contractuales.
 *
 * Este módulo no conoce Supabase: recibe la estructura existente y devuelve un
 * plan revisable. La ejecución real se hace con un ejecutor inyectado para
 * poder probar la reversión completa sin tocar la base de datos.
 */

import {contactFields,missingResponsibleFields} from "./installation-contact-status.ts";

export type UnifiedCsvRow = {
  row?: number;
  client_name?: string;
  awarded_company?: string;
  awarded_company_rut?: string;
  hq_region?: string;
  hq_city?: string;
  hq_commune?: string;
  hq_address?: string;
  contract_region?: string;
  contract_start?: string;
  contract_end?: string;
  hito_1_name?: string;
  hito_1_rut?: string;
  hito_1_phone?: string;
  hito_1_email?: string;
  hito_2_name?: string;
  hito_2_rut?: string;
  hito_2_phone?: string;
  hito_2_email?: string;
  responsible_name?: string;
  responsible_rut?: string;
  responsible_phone?: string;
  responsible_email?: string;
  client_rut?: string;
  client_email?: string;
  client_phone?: string;
  contract_name?: string;
  contract_code?: string;
  contract_budget?: string;
  contract_periodicity?: string;
  installation_name?: string;
  region?: string;
  commune?: string;
  city?: string;
  address?: string;
  delivery_contact?: string;
  delivery_email?: string;
  material_code?: string;
  material_name?: string;
  material_presentation?: string;
  quantity?: string;
  unit?: string;
  quantity_scope?: string;
};

export type ExistingInstallation = {
  id: string;
  name: string;
  region?: string | null;
  city?: string | null;
  commune?: string | null;
  address?: string | null;
  delivery_contact_name?: string | null;
  delivery_email?: string | null;
  base_data?: unknown;
};

export type ExistingContract = {
  id: string;
  name: string;
  code?: string | null;
  net_budget?: number | string | null;
  start_date?: string | null;
  end_date?: string | null;
  rules?: unknown;
  installations?: ExistingInstallation[];
};

export type ExistingClient = {
  id: string;
  legal_name: string;
  rut?: string | null;
  central_email?: string | null;
  central_phone?: string | null;
  address?: string | null;
  business_center_id?: string | null;
  business_center?: string | null;
  tender_data?: unknown;
  contracts?: ExistingContract[];
};

export type ExistingMaterial = {
  id: string;
  name: string;
  presentation?: string | null;
  unit?: string | null;
  supplier_code?: string | null;
};

export type ExistingAssignment = {
  id: string;
  contract_id: string;
  material_id: string;
  installation_id?: string | null;
  authorized: boolean;
  authorized_qty?: number | string | null;
  notes?: string | null;
};

export type ExistingImportData = {
  clients: ExistingClient[];
  materials: ExistingMaterial[];
  assignments: ExistingAssignment[];
};

export type UnifiedClientOp = {
  key: string;
  rut: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  metadata?: Partial<UnifiedCsvRow>;
  isNew: boolean;
  id?: string;
  invalid?: boolean;
};

export type UnifiedContractOp = {
  key: string;
  clientKey: string;
  name: string;
  code: string | null;
  budget: number | null;
  periodicity: string | null;
  metadata?: Partial<UnifiedCsvRow>;
  isNew: boolean;
  id?: string;
  invalid?: boolean;
};

export type UnifiedInstallationOp = {
  key: string;
  contractKey: string;
  name: string;
  region: string | null;
  city: string | null;
  commune: string | null;
  address: string | null;
  delivery_contact: string | null;
  delivery_email: string | null;
  patch: Record<string, string>;
  metadata?: Partial<UnifiedCsvRow>;
  isNew: boolean;
  id?: string;
  invalid?: boolean;
};

export type UnifiedAssignmentOp = {
  key: string;
  contractKey: string;
  materialId: string;
  materialName: string;
  installationKey: string | null;
  scope: "contrato" | "instalacion";
  quantity: number | null;
  notes: string;
  isNew: boolean;
  id?: string;
  invalid?: boolean;
};

export type UnifiedDetail = {
  row: number;
  level: "Cliente" | "Contrato" | "Instalación" | "Material";
  item: string;
  status: "NUEVO" | "EXISTE" | "CONFLICTO" | "DUPLICADO";
  reason?: string;
};

export type UnifiedPlan = {
  summary: {
    rows: number;
    clientsNew: number;
    clientsExisting: number;
    contractsNew: number;
    contractsExisting: number;
    installationsNew: number;
    installationsExisting: number;
    assignmentsNew: number;
    assignmentsExisting: number;
    conflicts: number;
    duplicates: number;
    newTotal: number;
  };
  details: UnifiedDetail[];
  clients: UnifiedClientOp[];
  contracts: UnifiedContractOp[];
  installations: UnifiedInstallationOp[];
  assignments: UnifiedAssignmentOp[];
};

const text = (v: unknown) => String(v ?? "").trim();
const fold = (v: unknown) =>
  text(v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es-CL")
    .replace(/\s+/g, " ");
const loose = (v: unknown) =>
  fold(v)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const rutNorm = (v: unknown) => text(v).toUpperCase().replace(/[^0-9K]/g, "");
const control = /[\u0000-\u001F\u007F]/;

export function isValidRut(value: unknown) {
  const rut = rutNorm(value);
  if (rut.length < 2) return false;
  const body = rut.slice(0, -1);
  const dv = rut.slice(-1);
  if (!/^\d+$/.test(body)) return false;
  let sum = 0;
  let factor = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const mod = 11 - (sum % 11);
  const expected = mod === 11 ? "0" : mod === 10 ? "K" : String(mod);
  return dv === expected;
}

function parseQty(raw: unknown): { value: number | null; error?: string } {
  const source = text(raw);
  if (!source) return { value: null };
  const cleaned = source.replace(/\$/g, "").replace(/\s/g, "");
  let n: number;
  if (cleaned.includes(",")) n = Number(cleaned.replace(/\./g, "").replace(",", "."));
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) n = Number(cleaned.replace(/\./g, ""));
  else n = Number(cleaned);
  if (!Number.isFinite(n)) return { value: null, error: "La cantidad no es numérica" };
  if (n < 0) return { value: null, error: "La cantidad no puede ser negativa" };
  return { value: n };
}

function parseBudget(raw: unknown): { value: number | null; error?: string } {
  const source = text(raw);
  if (!source) return { value: null };
  const cleaned = source.replace(/\$/g, "").replace(/\s/g, "");
  const n = cleaned.includes(",")
    ? Number(cleaned.replace(/\./g, "").replace(",", "."))
    : Number(cleaned);
  if (!Number.isFinite(n)) return { value: null, error: "El presupuesto no es numérico" };
  if (n < 0) return { value: null, error: "El presupuesto no puede ser negativo" };
  return { value: n };
}

const same = (a: unknown, b: unknown) => fold(a) === fold(b);
const differs = (a: unknown, b: unknown) => Boolean(text(a)) && Boolean(text(b)) && !same(a, b);

export const administrativeFields = {
  client: ["awarded_company","awarded_company_rut","hq_region","hq_city","hq_commune","hq_address"] as const,
  contract: ["contract_region","contract_start","contract_end","hito_1_name","hito_1_rut","hito_1_phone","hito_1_email","hito_2_name","hito_2_rut","hito_2_phone","hito_2_email"] as const,
  installation: ["responsible_name","responsible_rut","responsible_phone","responsible_email"] as const,
};
const administrativeLabels: Record<string,string> = {"awarded_company":"Empresa adjudicada","awarded_company_rut":"RUT empresa adjudicada","hq_region":"Región casa matriz","hq_city":"Ciudad casa matriz","hq_commune":"Comuna casa matriz","hq_address":"Dirección casa matriz","contract_region":"Región contrato","contract_start":"Fecha inicio contrato","contract_end":"Fecha término contrato","hito_1_name":"ITO/Hito 1 nombre","hito_1_rut":"ITO/Hito 1 RUT","hito_1_phone":"ITO/Hito 1 teléfono","hito_1_email":"ITO/Hito 1 correo","hito_2_name":"ITO/Hito 2 nombre","hito_2_rut":"ITO/Hito 2 RUT","hito_2_phone":"ITO/Hito 2 teléfono","hito_2_email":"ITO/Hito 2 correo","responsible_name":"Responsable instalación nombre","responsible_rut":"Responsable instalación RUT","responsible_phone":"Responsable instalación teléfono","responsible_email":"Responsable instalación correo"};

export type ExistingAdministrativeReview = {
  row:number;
  level:"Cliente"|"Contrato"|"Instalación";
  id:string;
  clientId:string;
  item:string;
  field:string;
  stored:string;
  incoming:string;
  status:"FALTANTE"|"DIFERENCIA";
};
const territoryFold=(v:unknown)=>fold(v).replace(/^region\s+(de\s+|del\s+)?/,"").replace(/^(la|los)\s+/,"").replace(/\s+/g,"");
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
/** Solo lectura: compara datos documentados y no crea instrucciones de escritura. */
export function compareExistingAdministrative(rows:UnifiedCsvRow[],existing:ExistingImportData,centers:Array<{id:string;name:string;rut:string}>=[]):ExistingAdministrativeReview[]{
 const result:ExistingAdministrativeReview[]=[],seen=new Set<string>();
 const compare=(row:number,level:ExistingAdministrativeReview["level"],id:string,clientId:string,item:string,field:string,incoming:unknown,stored:unknown,normalize:(v:unknown)=>string=fold)=>{
   const source=text(incoming),before=text(stored);
   if(!source||normalize(source)===normalize(before))return;
   const key=[level,id,field,normalize(source)].join("|");if(seen.has(key))return;seen.add(key);
   result.push({row,level,id,clientId,item,field,stored:before,incoming:source,status:before?"DIFERENCIA":"FALTANTE"});
 };
 for(const [index,r] of rows.entries()){
   const row=Number(r.row)||index+2,clientMatches=existing.clients.filter(c=>rutNorm(c.rut)&&rutNorm(c.rut)===rutNorm(r.client_rut));
   if(clientMatches.length!==1)continue;
   const c=clientMatches[0],hq=record(record(c.tender_data).headquarters),center=centers.find(x=>x.id===c.business_center_id);
   const cv=(field:string,incoming:unknown,stored:unknown,norm?:(v:unknown)=>string)=>compare(row,"Cliente",c.id,c.id,c.legal_name,field,incoming,stored,norm);
   cv("Razón social",r.client_name,c.legal_name);cv("Empresa adjudicada",r.awarded_company,center?.name||c.business_center);
   cv("RUT empresa adjudicada",r.awarded_company_rut,center?.rut,rutNorm);
   cv("Región casa matriz",r.hq_region,hq.region,territoryFold);cv("Ciudad casa matriz",r.hq_city,hq.city);cv("Comuna casa matriz",r.hq_commune,hq.commune);cv("Dirección casa matriz",r.hq_address,c.address);
   cv("Teléfono central",r.client_phone,c.central_phone);cv("Correo central",r.client_email,c.central_email);
   const contracts=c.contracts||[],code=text(r.contract_code);
   const codeMatches=code?contracts.filter(x=>x.code&&same(x.code,code)):[];
   const nameMatches=contracts.filter(x=>same(x.name,r.contract_name)&&(!code||!x.code||same(x.code,code)));
   const matches=codeMatches.length?codeMatches:nameMatches;
   if(matches.length!==1)continue;
   const k=matches[0],rules=record(k.rules),contacts=Array.isArray(rules.contract_contacts)?rules.contract_contacts:[];
   const kv=(field:string,incoming:unknown,stored:unknown,norm?:(v:unknown)=>string)=>compare(row,"Contrato",k.id,c.id,k.name,field,incoming,stored,norm);
   kv("Nombre contrato",r.contract_name,k.name);kv("Código",r.contract_code,k.code);kv("Región contrato",r.contract_region,rules.region,territoryFold);
   kv("Fecha inicio",r.contract_start,k.start_date);kv("Fecha término",r.contract_end,k.end_date);kv("Periodicidad",r.contract_periodicity,rules.periodicity);
   const budget=parseBudget(r.contract_budget);if(budget.value!==null&&!budget.error)kv("Presupuesto mensual neto",budget.value,rules.material_budget_configured===false?null:k.net_budget,(v)=>text(v)===""?"":String(Number(v)));
   for(const i of [0,1] as const){
    const contact=record(contacts[i]),p=i===0?"hito_1":"hito_2";
    for(const [key,label] of [["name","Nombre"],["rut","RUT"],["phone","Teléfono"],["email","Correo"]] as const){
     kv("ITO/Hito "+(i+1)+" · "+label,r[(p+"_"+key) as keyof UnifiedCsvRow],contact[key],key==="rut"?rutNorm:fold);
    }
   }
   if(!text(r.installation_name))continue;
   const installations=(k.installations||[]).filter(x=>same(x.name,r.installation_name));if(installations.length!==1)continue;
   const s=installations[0],responsible=record(record(s.base_data).responsible_contact);
   const sv=(field:string,incoming:unknown,stored:unknown,norm?:(v:unknown)=>string)=>compare(row,"Instalación",s.id,c.id,s.name,field,incoming,stored,norm);
   sv("Región",r.region,s.region,territoryFold);sv("Comuna",r.commune,s.commune);sv("Ciudad",r.city,s.city);sv("Dirección",r.address,s.address);
   sv("Receptor",r.delivery_contact,s.delivery_contact_name);sv("Correo de entrega",r.delivery_email,s.delivery_email);
   for(const [key,label] of [["name","Nombre"],["rut","RUT"],["phone","Teléfono"],["email","Correo"]] as const){
    sv("Responsable · "+label,r[("responsible_"+key) as keyof UnifiedCsvRow],responsible[key],key==="rut"?rutNorm:fold);
   }
 }
 return result;
}

export type InstallationContactReview={
 key:string;name:string;client:string;contract:string;clientId?:string;installationId?:string;row?:number;
 missing:string[];documented:string[];isNew:boolean;
};
/** Only data associated with the exact valid installation operation counts. No receiver/ITO fallback. */
export function installationContactReview(plan:UnifiedPlan,existing:ExistingImportData,rows:UnifiedCsvRow[],differences:ExistingAdministrativeReview[]):InstallationContactReview[]{
 const result:InstallationContactReview[]=[];
 for(const site of plan.installations){
  const contract=plan.contracts.find(k=>k.key===site.contractKey),client=contract&&plan.clients.find(c=>c.key===contract.clientKey);
  if(!contract||!client)continue;
  const stored=site.id?existing.clients.find(c=>c.id===client.id)?.contracts?.find(k=>k.id===contract.id)?.installations?.find(i=>i.id===site.id):undefined;
  const doc=Object.fromEntries(contactFields.map(([key])=>[key,site.metadata?.[("responsible_"+key) as keyof UnifiedCsvRow]]));
  const contact=site.isNew?doc:record(record(stored?.base_data).responsible_contact);
  const missing=missingResponsibleFields(contact);
  const documented=site.isNew?[]:contactFields.filter(([,label])=>missing.includes(label)&&differences.some(d=>d.level==="Instalación"&&d.id===site.id&&d.clientId===client.id&&d.status==="FALTANTE"&&d.field==="Responsable · "+label)).map(([,label])=>label);
  const raw=rows.find(r=>rutNorm(r.client_rut)===rutNorm(client.rut)&&same(r.installation_name,site.name)&&(contract.code?same(r.contract_code,contract.code)||(!text(r.contract_code)&&same(r.contract_name,contract.name)):same(r.contract_name,contract.name)));
  if(missing.length)result.push({key:site.key,name:site.name,client:client.name,contract:contract.name,clientId:client.id,installationId:site.id,row:raw?.row,missing,documented,isNew:site.isNew});
 }
 return result;
}

const FIELD_LABELS: Record<string, string> = {
  region: "región",
  city: "ciudad",
  commune: "comuna",
  address: "dirección",
  delivery_contact_name: "contacto de entrega",
  delivery_email: "correo de entrega",
};

export function buildUnifiedPlan(rows: UnifiedCsvRow[], existing: ExistingImportData): UnifiedPlan {
  if (!Array.isArray(rows) || !rows.length) throw new Error("El CSV no contiene filas");
  if (rows.length > 2000) throw new Error("El CSV supera el máximo de 2.000 filas");

  const details: UnifiedDetail[] = [];
  const detailSeen = new Set<string>();
  const clientIndex = new Map<string, UnifiedClientOp>();
  const contractIndex = new Map<string, UnifiedContractOp>();
  const installationIndex = new Map<string, UnifiedInstallationOp>();
  const assignmentIndex = new Map<string, UnifiedAssignmentOp>();
  const existingAssignmentIds = new Set<string>();
  let existingAssignments = 0;

  const clientsByRut = new Map<string, ExistingClient>();
  const ambiguousRuts = new Set<string>();
  for (const client of existing.clients || []) {
    const key = rutNorm(client.rut);
    if (!key) continue;
    if (clientsByRut.has(key) && clientsByRut.get(key)!.id !== client.id) ambiguousRuts.add(key);
    else clientsByRut.set(key, client);
  }
  const materials = existing.materials || [];
  const assignments = existing.assignments || [];

  const detail = (row: number, level: UnifiedDetail["level"], item: string, status: UnifiedDetail["status"], reason?: string) => {
    const key = [level, item, status, reason || ""].join("|");
    if (detailSeen.has(key)) return;
    detailSeen.add(key);
    details.push({ row, level, item, status, ...(reason ? { reason } : {}) });
  };

  const mergeMetadata=(op: UnifiedClientOp|UnifiedContractOp|UnifiedInstallationOp, raw: UnifiedCsvRow, fields: readonly (keyof UnifiedCsvRow)[], row: number, level: UnifiedDetail["level"])=>{
    if (!op.isNew) return;
    const metadata=op.metadata||(op.metadata={});
    for(const key of fields){
      const value=text(raw[key]);
      if(!value)continue;
      if(differs(metadata[key],value)){
        op.invalid=true;
        detail(row,level,op.name,"CONFLICTO","Datos incompatibles: "+(administrativeLabels[key]||key));
      }else if(!metadata[key])Object.assign(metadata,{[key]:value});
    }
  };
  for (const [index, raw] of rows.entries()) {
    const rowNumber = Number(raw.row) || index + 2;
    const blocked = new Set<"client" | "contract" | "installation" | "material">();

    const clientName = text(raw.client_name);
    const clientRut = rutNorm(raw.client_rut);

    if (!clientName || !clientRut) {
      detail(rowNumber, "Cliente", clientName || "Sin nombre", "CONFLICTO", "El nombre y el RUT del cliente son obligatorios");
      blocked.add("client");
    }
    if (control.test(clientName) || clientName.length > 200) {
      detail(rowNumber, "Cliente", clientName || "Sin nombre", "CONFLICTO", "Nombre de cliente inválido o demasiado largo");
      blocked.add("client");
    }

    let existingClient = clientsByRut.get(clientRut);
    if (!blocked.has("client") && !existingClient && !isValidRut(raw.client_rut)) {
      detail(rowNumber, "Cliente", clientName, "CONFLICTO", "RUT inválido; corrige el dígito verificador antes de importar");
      blocked.add("client");
    }

    if (ambiguousRuts.has(clientRut)) {
      detail(rowNumber, "Cliente", clientName, "CONFLICTO", "Existen varios clientes guardados con el mismo RUT. Se requiere depuración; no se creará otro cliente.");
      continue;
    }

    const clientKey = "rut:" + clientRut;
    if (!blocked.has("client")) {
      let clientOp = clientIndex.get(clientKey);
      if (!clientOp) {
        clientOp = {
          key: clientKey,
          rut: clientRut,
          name: clientName,
          email: text(raw.client_email) || null,
          phone: text(raw.client_phone) || null,
          address: null,
          isNew: !existingClient,
          id: existingClient?.id,
        };
        clientIndex.set(clientKey, clientOp);
        detail(rowNumber, "Cliente", clientName, clientOp.isNew ? "NUEVO" : "EXISTE", clientOp.isNew ? `RUT ${text(raw.client_rut)}` : "Se conserva el cliente existente identificado por RUT");
      } else if (!same(clientOp.name, clientName)) {
        if (existingClient) {
          detail(rowNumber, "Cliente", existingClient.legal_name, "EXISTE", `Mismo RUT: se reutiliza el cliente existente; nombre alternativo en archivo: "${clientName}"`);
        } else {
          clientOp.invalid = true;
          detail(rowNumber, "Cliente", clientName, "CONFLICTO", `El mismo RUT nuevo aparece con dos nombres: "${clientOp.name}" y "${clientName}"`);
          blocked.add("client");
        }
      }
      if (existingClient && !same(existingClient.legal_name, clientName)) {
        detail(rowNumber, "Cliente", existingClient.legal_name, "EXISTE", `RUT ya registrado; se conserva el nombre existente y no se sobrescribe con "${clientName}"`);
      }
      mergeMetadata(clientOp,raw,administrativeFields.client,rowNumber,"Cliente");
      if(clientOp.isNew){
        for(const [field,value] of [["email",text(raw.client_email)],["phone",text(raw.client_phone)]] as const){
          if(differs(clientOp[field],value)){clientOp.invalid=true;detail(rowNumber,"Cliente",clientName,"CONFLICTO","Datos centrales incompatibles: "+field);}
          else if(!clientOp[field]&&value)clientOp[field]=value;
        }
        clientOp.address=text(clientOp.metadata?.hq_address)||null;
      }
      if (clientOp.invalid) blocked.add("client");
    }

    if (blocked.has("client")) continue;

    const contractName = text(raw.contract_name);
    if (!contractName) {
      detail(rowNumber, "Contrato", "Sin contrato", "CONFLICTO", "El nombre del contrato es obligatorio");
      blocked.add("contract");
    }
    const contractCode = text(raw.contract_code) || null;
    if (contractCode && (control.test(contractCode) || contractCode.length > 80)) {
      detail(rowNumber, "Contrato", contractName || contractCode, "CONFLICTO", "Código de contrato inválido o demasiado largo");
      blocked.add("contract");
    }
    const budgetResult = parseBudget(raw.contract_budget);
    if (budgetResult.error) {
      detail(rowNumber, "Contrato", contractName, "CONFLICTO", budgetResult.error);
      blocked.add("contract");
    }

    let contractOp: UnifiedContractOp | undefined;
    if (!blocked.has("contract")) {
      const contracts = existingClient?.contracts || [];
      const codeMatch = contractCode ? contracts.find((c) => c.code && same(c.code, contractCode)) : undefined;
      const nameMatches = contracts.filter((c) => same(c.name, contractName));
      let matched: ExistingContract | undefined = codeMatch;
      let preserveName = false;
      let codeNotStored = false;
      if (!matched) {
        if (nameMatches.length === 1) {
          const candidate = nameMatches[0];
          if (contractCode && text(candidate.code) && !same(candidate.code, contractCode)) {
            matched = undefined; // Homónimo con otro código: es un contrato distinto.
          } else {
            matched = candidate;
            codeNotStored = Boolean(contractCode && !text(candidate.code));
          }
        } else if (nameMatches.length > 1) {
          detail(rowNumber, "Contrato", contractName, "CONFLICTO", "Existen varios contratos con el mismo nombre en el cliente; informa contrato_codigo");
          blocked.add("contract");
        }
      }
      if (codeMatch && !same(codeMatch.name, contractName)) preserveName = true;

      if (!blocked.has("contract")) {
        const key = matched
          ? "id:" + matched.id
          : "new:" + clientKey + ":" + (contractCode ? "code:" + fold(contractCode) : "name:" + loose(contractName));
        contractOp = contractIndex.get(key);
        if (!contractOp) {
          contractOp = {
            key,
            clientKey,
            name: contractName,
            code: contractCode,
            budget: budgetResult.value,
            periodicity: text(raw.contract_periodicity) || null,
            isNew: !matched,
            id: matched?.id,
          };
          contractIndex.set(key, contractOp);
          if (matched) {
            const notes = [
              preserveName ? `Se conserva el nombre existente "${matched.name}"` : "",
              codeNotStored ? "El contrato existente no tiene código guardado; no se sobrescribe" : "",
            ].filter(Boolean).join(". ");
            detail(rowNumber, "Contrato", matched.name, "EXISTE", notes || "Se conserva el contrato existente");
          } else {
            detail(rowNumber, "Contrato", contractName, "NUEVO", contractCode ? `Código ${contractCode}` : undefined);
          }
        } else {
          if (!same(contractOp.name, contractName)) {
            contractOp.invalid = true;
            detail(rowNumber, "Contrato", contractName, "CONFLICTO", `El mismo código de contrato aparece con dos nombres: "${contractOp.name}" y "${contractName}"`);
            blocked.add("contract");
          }
          if (contractOp.isNew && budgetResult.value != null && contractOp.budget != null && contractOp.budget !== budgetResult.value) {
            contractOp.invalid = true;
            detail(rowNumber, "Contrato", contractName, "CONFLICTO", "El mismo contrato nuevo aparece con dos presupuestos distintos");
            blocked.add("contract");
          }
        }
      }
    }

    if (blocked.has("contract") || !contractOp) continue;
    mergeMetadata(contractOp,raw,administrativeFields.contract,rowNumber,"Contrato");
    if (contractOp.invalid) continue;

    const installationName = text(raw.installation_name);
    let installationOp: UnifiedInstallationOp | undefined;
    if (installationName) {
      if (control.test(installationName) || installationName.length > 200) {
        detail(rowNumber, "Instalación", installationName, "CONFLICTO", "Nombre de instalación inválido o demasiado largo");
        blocked.add("installation");
      }
      const key = contractOp.key + "|inst:" + loose(installationName);
      installationOp = installationIndex.get(key);
      if (!blocked.has("installation")) {
        if (!installationOp) {
          const existingContract = existingClient?.contracts?.find((c) => c.id === contractOp!.id);
          const inContract = existingContract?.installations || [];
          const matches = inContract.filter((i) => same(i.name, installationName));
          if (matches.length > 1) {
            detail(rowNumber, "Instalación", installationName, "CONFLICTO", "La instalación aparece duplicada en el contrato; revisa el maestro antes de importar");
            blocked.add("installation");
          } else {
            const current = matches[0];
            const incoming: Record<string, string> = {
              region: text(raw.region),
              city: text(raw.city),
              commune: text(raw.commune),
              address: text(raw.address),
              delivery_contact_name: text(raw.delivery_contact),
              delivery_email: text(raw.delivery_email),
            };
            if (current) {
              for (const [field, label] of Object.entries(FIELD_LABELS)) {
                if (differs(incoming[field], (current as any)[field])) {
                  detail(rowNumber, "Instalación", current.name, "CONFLICTO", `La ${label} del CSV no coincide con la existente; no se sobrescribe (CSV: ${incoming[field]})`);
                }
              }
              installationOp = {
                key,
                contractKey: contractOp.key,
                name: current.name,
                region: incoming.region || null,
                city: incoming.city || null,
                commune: incoming.commune || null,
                address: incoming.address || null,
                delivery_contact: incoming.delivery_contact_name || null,
                delivery_email: incoming.delivery_email || null,
                patch: {},
                isNew: false,
                id: current.id,
              };
              installationIndex.set(key, installationOp);
              detail(rowNumber, "Instalación", current.name, "EXISTE", "Se conserva la instalación existente sin sobrescribir sus datos");
            } else {
              installationOp = {
                key,
                contractKey: contractOp.key,
                name: installationName,
                region: incoming.region || null,
                city: incoming.city || null,
                commune: incoming.commune || null,
                address: incoming.address || null,
                delivery_contact: incoming.delivery_contact_name || null,
                delivery_email: incoming.delivery_email || null,
                patch: {},
                isNew: true,
              };
              installationIndex.set(key, installationOp);
              detail(rowNumber, "Instalación", installationName, "NUEVO", incoming.commune || incoming.city || incoming.region || undefined);
            }
          }
        } else {
          const compare: Array<[string, string | null]> = [
            ["region", installationOp.region],
            ["city", installationOp.city],
            ["commune", installationOp.commune],
            ["address", installationOp.address],
            ["delivery_contact_name", installationOp.delivery_contact],
            ["delivery_email", installationOp.delivery_email],
          ];
          const incoming: Record<string, string> = {
            region: text(raw.region),
            city: text(raw.city),
            commune: text(raw.commune),
            address: text(raw.address),
            delivery_contact_name: text(raw.delivery_contact),
            delivery_email: text(raw.delivery_email),
          };
          for (const [field] of compare) {
            if (differs(incoming[field], (installationOp as any)[field])) {
              installationOp.invalid = true;
              detail(rowNumber, "Instalación", installationName, "CONFLICTO", `La misma instalación aparece con ${FIELD_LABELS[field]} distinta dentro del CSV`);
            }
          }
        }
      }
      if(installationOp)mergeMetadata(installationOp,raw,administrativeFields.installation,rowNumber,"Instalación");
      if (installationOp?.invalid) blocked.add("installation");
    }

    if (blocked.has("installation")) continue;

    const materialName = text(raw.material_name);
    const materialCode = text(raw.material_code);
    const materialPresentation = text(raw.material_presentation);
    if (!materialName && !materialCode) continue;

    let material: ExistingMaterial | undefined;
    const codeMatches = materialCode ? materials.filter((m) => m.supplier_code && same(m.supplier_code, materialCode)) : [];
    let nameMatches = materialName ? materials.filter((m) => same(m.name, materialName)) : [];
    if (nameMatches.length > 1 && materialPresentation) {
      const narrowed = nameMatches.filter((m) => same(m.presentation, materialPresentation));
      if (narrowed.length) nameMatches = narrowed;
    }
    if (codeMatches.length > 1) {
      detail(rowNumber, "Material", materialName || materialCode, "CONFLICTO", "El código de material coincide con más de un registro del maestro");
      blocked.add("material");
    } else if (codeMatches.length === 1) {
      material = codeMatches[0];
      if (nameMatches.length && !nameMatches.some((m) => m.id === material!.id)) {
        detail(rowNumber, "Material", materialName || materialCode, "CONFLICTO", `El código apunta a "${material.name}" pero el nombre del CSV apunta a "${nameMatches[0].name}"`);
        blocked.add("material");
      } else if (materialName && !same(material.name, materialName)) {
        detail(rowNumber, "Material", material.name, "CONFLICTO", `El código existe, pero el nombre del CSV ("${materialName}") difiere del maestro`);
        blocked.add("material");
      }
    } else if (nameMatches.length === 1) {
      material = nameMatches[0];
      if (materialCode) {
        detail(rowNumber, "Material", material.name, "CONFLICTO", `El código "${materialCode}" no existe en el maestro; el nombre coincide con un material. Corrige el código o retíralo`);
        blocked.add("material");
      }
    } else if (nameMatches.length > 1) {
      detail(rowNumber, "Material", materialName || materialCode, "CONFLICTO", "El nombre del material coincide con varios registros; agrega material_presentacion o el código del maestro");
      blocked.add("material");
    } else {
      detail(rowNumber, "Material", materialName || materialCode || "Sin material", "CONFLICTO", "El material no existe en el maestro. Créalo o corrige código/nombre; la importación no inventa materiales");
      blocked.add("material");
    }

    if (blocked.has("material") || !material) continue;

    const scopeRaw = fold(raw.quantity_scope);
    let scope: "contrato" | "instalacion";
    if (scopeRaw === "contrato") scope = "contrato";
    else if (scopeRaw === "instalacion" || scopeRaw === "") scope = installationOp ? "instalacion" : "contrato";
    else {
      detail(rowNumber, "Material", material.name, "CONFLICTO", `alcance_cantidad debe ser "contrato" o "instalacion" (recibido: "${text(raw.quantity_scope)}")`);
      blocked.add("material");
      continue;
    }
    if (scope === "instalacion" && !installationOp) {
      detail(rowNumber, "Material", material.name, "CONFLICTO", "Una cantidad por instalación requiere instalacion_nombre");
      blocked.add("material");
      continue;
    }

    const qtyResult = parseQty(raw.quantity);
    if (qtyResult.error) {
      detail(rowNumber, "Material", material.name, "CONFLICTO", qtyResult.error);
      blocked.add("material");
      continue;
    }
    const quantity = qtyResult.value;
    const materialLabel = material.name + " · " + (scope === "instalacion" ? installationOp!.name : "contrato");

    const key = contractOp.key + "|mat:" + material.id + "|" + (scope === "instalacion" ? installationOp!.key : "contrato");
    const existingAssignment = contractOp.id
      ? assignments.find(
          (a) =>
            a.contract_id === contractOp!.id &&
            a.material_id === material!.id &&
            (scope === "instalacion" ? a.installation_id === installationOp!.id : !a.installation_id)
        )
      : undefined;

    if (existingAssignment) {
      let reason = "La asignación ya existe y se conserva";
      let conflict = false;
      if (!existingAssignment.authorized) {
        reason = "Existe una exclusión configurada para este material; no se reautoriza automáticamente";
        conflict = true;
      } else if (scope === "contrato") {
        reason = quantity != null
          ? `La autorización contractual ya existe; la cantidad documentada (${quantity}) no se distribuye ni se sobrescribe`
          : "La autorización contractual ya existe y se conserva";
      } else if (quantity != null) {
        const configured = Number(existingAssignment.authorized_qty || 0);
        if (configured !== quantity) {
          reason = `Cantidad máxima ya configurada (${configured}); no se modifica automáticamente a ${quantity}`;
          conflict = true;
        }
      }
      if (!conflict && !existingAssignmentIds.has(existingAssignment.id)) {
        existingAssignmentIds.add(existingAssignment.id);
        existingAssignments++;
      }
      detail(rowNumber, "Material", materialLabel, conflict ? "CONFLICTO" : "EXISTE", reason);
      continue;
    }

    const unit = text(raw.unit) || material.unit || "";
    const notes =
      scope === "contrato"
        ? quantity != null
          ? `Cantidad contractual documentada: ${quantity}${unit ? " " + unit : ""}; no distribuida por instalación. Importación CSV.`
          : "Material autorizado a nivel contractual. Importación CSV."
        : quantity != null
          ? `Máximo por instalación documentado en CSV${unit ? " (" + unit + ")" : ""}.`
          : "Material autorizado sin cantidad máxima documentada. Importación CSV.";

    const previous = assignmentIndex.get(key);
    if (previous) {
      if (previous.scope !== scope || previous.quantity !== quantity) {
        previous.invalid = true;
        detail(rowNumber, "Material", materialLabel, "CONFLICTO", "El mismo material aparece repetido con cantidades o alcances distintos");
      } else {
        detail(rowNumber, "Material", materialLabel, "DUPLICADO", "Fila repetida dentro del CSV; se procesará una sola vez");
      }
      continue;
    }

    const assignmentOp: UnifiedAssignmentOp = {
      key,
      contractKey: contractOp.key,
      materialId: material.id,
      materialName: material.name,
      installationKey: scope === "instalacion" ? installationOp!.key : null,
      scope,
      quantity,
      notes,
      isNew: true,
    };
    assignmentIndex.set(key, assignmentOp);
    detail(
      rowNumber,
      "Material",
      materialLabel,
      "NUEVO",
      scope === "contrato" ? "Autorización contractual; cantidad no distribuida" : quantity != null ? `Máximo por instalación: ${quantity}${unit ? " " + unit : ""}` : "Autorizado sin cantidad máxima"
    );
  }

  const clients = [...clientIndex.values()];
  const contracts = [...contractIndex.values()];
  const installations = [...installationIndex.values()];
  const assignmentsToCreate = [...assignmentIndex.values()];

  const validClients = clients.filter((c) => !c.invalid);
  const validClientKeys = new Set(validClients.map((c) => c.key));
  const validContracts = contracts.filter((c) => !c.invalid && validClientKeys.has(c.clientKey));
  const validContractKeys = new Set(validContracts.map((c) => c.key));
  const validInstallations = installations.filter((i) => !i.invalid && validContractKeys.has(i.contractKey));
  const validInstallationKeys = new Set(validInstallations.map((i) => i.key));
  const validAssignments = assignmentsToCreate.filter(
    (a) => !a.invalid && validContractKeys.has(a.contractKey) && (!a.installationKey || validInstallationKeys.has(a.installationKey))
  );

  const conflicts = details.filter((d) => d.status === "CONFLICTO").length;
  const duplicates = details.filter((d) => d.status === "DUPLICADO").length;
  const clientsNew = validClients.filter((c) => c.isNew).length;
  const contractsNew = validContracts.filter((c) => c.isNew).length;
  const installationsNew = validInstallations.filter((i) => i.isNew).length;
  const assignmentsNew = validAssignments.length;

  return {
    summary: {
      rows: rows.length,
      clientsNew,
      clientsExisting: validClients.length - clientsNew,
      contractsNew,
      contractsExisting: validContracts.length - contractsNew,
      installationsNew,
      installationsExisting: validInstallations.length - installationsNew,
      assignmentsNew,
      assignmentsExisting: existingAssignments,
      conflicts,
      duplicates,
      newTotal: clientsNew + contractsNew + installationsNew + assignmentsNew,
    },
    details,
    clients: validClients,
    contracts: validContracts,
    installations: validInstallations,
    assignments: validAssignments,
  };
}

export type UnifiedImportExecutor = {
  createClient(op: UnifiedClientOp): Promise<string>;
  createContract(op: UnifiedContractOp, clientId: string): Promise<string>;
  createInstallation(op: UnifiedInstallationOp, contractId: string): Promise<string>;
  createAssignment(op: UnifiedAssignmentOp, contractId: string, installationId: string | null): Promise<string>;
  remove(table: "clients" | "contracts" | "installations" | "contract_materials", id: string): Promise<void>;
};

export type UnifiedCommitResult = {
  clients: number;
  contracts: number;
  installations: number;
  assignments: number;
};

/**
 * Ejecuta el plan en orden y revierte todo lo creado si una operación falla.
 * La reversión solo elimina identificadores creados en esta ejecución.
 */
export async function runUnifiedCommit(plan: UnifiedPlan, executor: UnifiedImportExecutor): Promise<UnifiedCommitResult> {
  const created: Array<{ table: "clients" | "contracts" | "installations" | "contract_materials"; id: string }> = [];
  const clientIds = new Map<string, string>();
  const contractIds = new Map<string, string>();
  const installationIds = new Map<string, string>();
  const result: UnifiedCommitResult = { clients: 0, contracts: 0, installations: 0, assignments: 0 };

  for (const client of plan.clients) if (!client.isNew && client.id) clientIds.set(client.key, client.id);
  for (const contract of plan.contracts) if (!contract.isNew && contract.id) contractIds.set(contract.key, contract.id);
  for (const installation of plan.installations) if (!installation.isNew && installation.id) installationIds.set(installation.key, installation.id);

  try {
    for (const client of plan.clients.filter((c) => c.isNew)) {
      const id = await executor.createClient(client);
      clientIds.set(client.key, id);
      created.push({ table: "clients", id });
      result.clients++;
    }

    for (const contract of plan.contracts.filter((c) => c.isNew)) {
      const clientId = clientIds.get(contract.clientKey);
      if (!clientId) throw new Error(`No se encontró el cliente para el contrato ${contract.name}`);
      const id = await executor.createContract(contract, clientId);
      contractIds.set(contract.key, id);
      created.push({ table: "contracts", id });
      result.contracts++;
    }

    for (const installation of plan.installations.filter((i) => i.isNew)) {
      const contractId = contractIds.get(installation.contractKey);
      if (!contractId) throw new Error(`No se encontró el contrato para la instalación ${installation.name}`);
      const id = await executor.createInstallation(installation, contractId);
      installationIds.set(installation.key, id);
      created.push({ table: "installations", id });
      result.installations++;
    }

    for (const assignment of plan.assignments) {
      const contractId = contractIds.get(assignment.contractKey);
      if (!contractId) throw new Error(`No se encontró el contrato para el material ${assignment.materialName}`);
      const installationId = assignment.installationKey ? installationIds.get(assignment.installationKey) : null;
      if (assignment.installationKey && !installationId) throw new Error(`No se encontró la instalación para el material ${assignment.materialName}`);
      const id = await executor.createAssignment(assignment, contractId, installationId || null);
      created.push({ table: "contract_materials", id });
      result.assignments++;
    }
  } catch (error: any) {
    const rollbackErrors: string[] = [];
    for (const item of [...created].reverse()) {
      try {
        await executor.remove(item.table, item.id);
      } catch (rollbackError: any) {
        rollbackErrors.push(`${item.table}/${item.id}: ${rollbackError?.message || "error desconocido"}`);
      }
    }
    const base = error?.message || "Error desconocido durante la importación";
    const message = rollbackErrors.length
      ? `La importación falló (${base}). No se pudo revertir todo: ${rollbackErrors.join(" · ")}`
      : `La importación falló y se revirtieron todos los registros creados: ${base}`;
    const failure = new Error(message) as Error & { rolledBack: boolean; rollbackErrors: string[] };
    failure.rolledBack = rollbackErrors.length === 0;
    failure.rollbackErrors = rollbackErrors;
    throw failure;
  }

  return result;
}
