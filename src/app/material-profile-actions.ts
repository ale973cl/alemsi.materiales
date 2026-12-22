"use server";
import {createClient} from "@/lib/supabase/server";
import {revalidatePath} from "next/cache";
import {isIncludedAssignment,nonnegativeConfiguration,matrixMaterialScope} from "@/lib/material-profile-effective";

async function allowedContext(){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)throw new Error("Sesión no válida");
  const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();
  if(!profile?.active||!["Admin Total","Gerencia","Admin"].includes(profile.role))throw new Error("No autorizado para configurar materiales");
  return{supabase,user,profile};
}

export async function loadMaterialProfile(contractId:string,installationId:string|null){
  const {supabase,profile}=await allowedContext();
  if(!contractId)throw new Error("Contrato obligatorio");
  const {data:contract,error:ce}=await supabase.from("contracts").select("id,name,active,client_id,net_budget").eq("id",contractId).eq("active",true).single();
  if(ce||!contract)throw new Error("Contrato no válido o inactivo");

  let installation:any=null;
  if(installationId){
    const r=await supabase.from("installations").select("id,contract_id,name").eq("id",installationId).eq("contract_id",contractId).eq("active",true).single();
    if(r.error||!r.data)throw new Error("Instalación no válida para este contrato");
    installation=r.data;
  }

  const [a,m,c,h]=await Promise.all([
    installationId
      ? supabase.from("contract_materials").select("*").eq("contract_id",contractId).or(`installation_id.is.null,installation_id.eq.${installationId}`)
      : supabase.from("contract_materials").select("*").eq("contract_id",contractId).is("installation_id",null),
    supabase.from("materials").select("id,family,name,presentation,unit,supplier_code,current_net_price,active").eq("active",true).order("family").order("name"),
    supabase.from("client_materials").select("material_id,authorized").eq("client_id",contract.client_id),
    installationId
      ? supabase.from("historical_material_records").select("material_id,quantity,unit_net_price,period_label,source_sheet,delivery_date").eq("contract_id",contractId).eq("installation_id",installationId)
      : Promise.resolve({data:[],error:null}) as any
  ]);
  if(a.error)throw a.error;if(m.error)throw m.error;if(c.error)throw c.error;if(h.error)throw h.error;

  const clientCatalogConfigured=(c.data||[]).length>0;
  const clientAllowed=new Set((c.data||[]).filter((x:any)=>x.authorized).map((x:any)=>x.material_id));
  const catalogMaterials=clientCatalogConfigured?(m.data||[]).filter((x:any)=>clientAllowed.has(x.id)):(m.data||[]);

  const assignments=a.data||[];
  const general=new Map(assignments.filter((x:any)=>!x.installation_id).map((x:any)=>[x.material_id,x]));
  const specific=new Map(assignments.filter((x:any)=>x.installation_id===installationId).map((x:any)=>[x.material_id,x]));

  let materials:any[]=[];
  if(installationId){
    const effectiveIds=new Set<string>();
    for(const [materialId,row] of general as any){if(isIncludedAssignment(row))effectiveIds.add(materialId);}
    for(const [materialId,row] of specific as any){if(isIncludedAssignment(row))effectiveIds.add(materialId);else effectiveIds.delete(materialId);}
    materials=catalogMaterials.filter((x:any)=>effectiveIds.has(x.id));
  }else{
    const configuredIds=new Set(assignments.filter((x:any)=>isIncludedAssignment(x)).map((x:any)=>x.material_id));
    materials=catalogMaterials.filter((x:any)=>configuredIds.has(x.id));
  }

  const historyByMaterial:Record<string,any>={};
  for(const x of h.data||[]){
    const q=Number(x.quantity||0),p=x.unit_net_price==null?null:Number(x.unit_net_price),key=x.material_id;
    if(!historyByMaterial[key])historyByMaterial[key]={count:0,total_qty:0,max_qty:0,total_net:0,periods:[]};
    const r=historyByMaterial[key];
    r.count++;r.total_qty+=q;r.max_qty=Math.max(r.max_qty,q);if(p!=null)r.total_net+=q*p;
    r.periods.push({quantity:q,unit_net_price:p,period_label:x.period_label,source_reference:x.source_sheet,delivered_at:x.delivery_date});
  }
  Object.values(historyByMaterial).forEach((r:any)=>r.average_qty=r.count?r.total_qty/r.count:0);

  return{
    contract,
    installation,
    assignments,
    materials,
    catalogMaterials,
    clientCatalogConfigured,
    historyByMaterial,
    canEditHistoricalReference:["Admin Total","Gerencia"].includes(profile.role)
  };
}

export async function loadContractMaterialMatrix(contractId:string){
  const {supabase}=await allowedContext();
  if(!contractId)throw new Error("Contrato obligatorio");
  const {data:contract,error:ce}=await supabase.from("contracts").select("id,name,active,client_id,net_budget").eq("id",contractId).eq("active",true).single();
  if(ce||!contract)throw new Error("Contrato no válido o inactivo");
  const [i,a,m,c,periodProbe]=await Promise.all([
    supabase.from("installations").select("id,name,address,region,city,commune,active").eq("contract_id",contractId).eq("active",true).order("name"),
    supabase.from("contract_materials").select("*").eq("contract_id",contractId),
    supabase.from("materials").select("id,family,name,presentation,unit,supplier_code,current_net_price,active").eq("active",true).order("family").order("name"),
    supabase.from("client_materials").select("material_id,authorized").eq("client_id",contract.client_id),
    supabase.from("contract_materials").select("campaign_quantity_span_months").limit(0)
  ]);
  if(i.error)throw i.error;if(a.error)throw a.error;if(m.error)throw m.error;if(c.error)throw c.error;

  const clientCatalogConfigured=(c.data||[]).length>0;
  const clientAllowed=new Set((c.data||[]).filter((x:any)=>x.authorized).map((x:any)=>x.material_id));
  const catalogMaterials=clientCatalogConfigured?(m.data||[]).filter((x:any)=>clientAllowed.has(x.id)):(m.data||[]);
  const assignments=a.data||[];
  const effectiveByMaterial:Record<string,string[]>={};
  const quantitiesByMaterial:Record<string,Record<string,string>>={},periodsByMaterial:Record<string,Record<string,string>>={};
  const generalMaterialIds:string[]=[],includedIds=new Set<string>();
  const siteIds=(i.data||[]).map(x=>x.id);
  for(const material of catalogMaterials){
    const scope=matrixMaterialScope(assignments,material.id,siteIds);
    quantitiesByMaterial[material.id]=scope.quantities;
    const relevant=assignments.filter(r=>r.material_id===material.id);
    const general=relevant.find(r=>!r.installation_id);
    periodsByMaterial[material.id]=Object.fromEntries(Object.entries(scope.quantities).filter(([,q])=>Number(q)>0).map(([id])=>[id,String((relevant.find(r=>r.installation_id===id)||general)?.campaign_quantity_span_months??1)]));
    if(scope.isGeneral)generalMaterialIds.push(material.id);
    if(scope.isGeneral||scope.included.length){includedIds.add(material.id);effectiveByMaterial[material.id]=scope.included;}
  }
  const materials=catalogMaterials.filter((x:any)=>includedIds.has(x.id));
  return{contract,installations:i.data||[],materials,catalogMaterials,effectiveByMaterial,quantitiesByMaterial,periodsByMaterial,periodsAvailable:!periodProbe.error,generalMaterialIds};
}

type SaveMatrixRowInput={contract_id:string;material_id:string;installation_ids:string[]};
export async function saveContractMaterialMatrixRow(input:SaveMatrixRowInput){
  const {supabase}=await allowedContext();
  const {data:contract}=await supabase.from("contracts").select("id,client_id,active").eq("id",input.contract_id).eq("active",true).single();
  if(!contract)throw new Error("Contrato no válido o inactivo");
  const [{data:installations,error:ie},{data:material,error:me},{data:catalog,error:ca},{data:assignments,error:ae}]=await Promise.all([
    supabase.from("installations").select("id").eq("contract_id",input.contract_id).eq("active",true),
    supabase.from("materials").select("id,active").eq("id",input.material_id).eq("active",true).single(),
    supabase.from("client_materials").select("material_id,authorized").eq("client_id",contract.client_id),
    supabase.from("contract_materials").select("id,material_id,installation_id,authorized,authorized_qty,notes").eq("contract_id",input.contract_id).eq("material_id",input.material_id)
  ]);
  if(ie)throw ie;if(me||!material)throw new Error("Material no válido o inactivo");if(ca)throw ca;if(ae)throw ae;
  if((catalog||[]).length>0&&!catalog?.some((x:any)=>x.material_id===input.material_id&&x.authorized))throw new Error("Este material no está autorizado en el catálogo del cliente");

  const validIds=new Set((installations||[]).map((x:any)=>x.id));
  const selected=new Set((input.installation_ids||[]).filter(id=>validIds.has(id)));
  if(selected.size!==(input.installation_ids||[]).length)throw new Error("La selección contiene una instalación que no pertenece al contrato");

  const general=(assignments||[]).find((x:any)=>!x.installation_id);
  const specific=new Map((assignments||[]).filter((x:any)=>x.installation_id).map((x:any)=>[x.installation_id,x]));
  const shouldExist=selected.size>0;

  if(Boolean(general?.authorized)!==shouldExist){
    const {error}=await supabase.rpc("save_client_profile_material_config",{
      p_contract_id:input.contract_id,p_installation_id:null,p_material_id:input.material_id,p_assigned:shouldExist,
      p_authorized_qty:shouldExist?Number(general?.authorized_qty||0):0,p_period_type:null,p_period_value:null,p_quantity_limit:null,
      p_net_amount_limit:null,p_coverage_status:shouldExist?"included":"not_included",p_notes:shouldExist?(general?.notes||null):"Sin instalaciones seleccionadas en matriz"
    });
    if(error)throw new Error(error.message);
  }

  if(shouldExist){
    for(const installation of installations||[]){
      const current:any=specific.get(installation.id);
      const desired=selected.has(installation.id);
      const effectiveBefore=current?Boolean(current.authorized):Boolean(general?.authorized);
      if(desired){
        if(current&&!current.authorized){
          const {error}=await supabase.rpc("clear_installation_material_exception",{p_contract_id:input.contract_id,p_installation_id:installation.id,p_material_id:input.material_id});
          if(error)throw new Error(error.message);
        }else if(!general?.authorized&&!current?.authorized){
          // El nuevo perfil general ya deja esta instalación incluida por herencia.
        }
      }else if(effectiveBefore||!current){
        const {error}=await supabase.rpc("save_client_profile_material_config",{
          p_contract_id:input.contract_id,p_installation_id:installation.id,p_material_id:input.material_id,p_assigned:false,
          p_authorized_qty:0,p_period_type:null,p_period_value:null,p_quantity_limit:null,p_net_amount_limit:null,
          p_coverage_status:"not_included",p_notes:"Excluido desde matriz Material × Instalación"
        });
        if(error)throw new Error(error.message);
      }
    }
  }else{
    for(const installation of installations||[]){
      const current:any=specific.get(installation.id);
      if(current?.authorized){
        const {error}=await supabase.rpc("save_client_profile_material_config",{
          p_contract_id:input.contract_id,p_installation_id:installation.id,p_material_id:input.material_id,p_assigned:false,
          p_authorized_qty:0,p_period_type:null,p_period_value:null,p_quantity_limit:null,p_net_amount_limit:null,
          p_coverage_status:"not_included",p_notes:"Excluido desde matriz Material × Instalación"
        });
        if(error)throw new Error(error.message);
      }
    }
  }
  revalidatePath("/");
  return{ok:true,selected_count:selected.size,total_installations:(installations||[]).length};
}

type SaveInput={contract_id:string;installation_id:string|null;material_id:string;assigned:boolean;authorized_qty:number;historical_reference_qty?:number|null;period_type?:string|null;notes?:string|null;override_reason?:string|null};

export async function saveMaterialProfileConfig(input:SaveInput){
  const {supabase,user,profile}=await allowedContext();
  const {data:contract,error:contractError}=await supabase.from("contracts").select("client_id").eq("id",input.contract_id).eq("active",true).single();
  if(contractError||!contract)throw new Error("Contrato no válido");
  if(input.installation_id){const site=await supabase.from("installations").select("id").eq("id",input.installation_id).eq("contract_id",input.contract_id).eq("active",true).single();if(site.error||!site.data)throw Error("Instalación ajena o inactiva");}
  const material=await supabase.from("materials").select("id").eq("id",input.material_id).eq("active",true).single();if(material.error||!material.data)throw Error("Material no válido o inactivo");
  const {data:catalog,error:catalogError}=await supabase.from("client_materials").select("material_id,authorized").eq("client_id",contract.client_id);
  if(catalogError)throw Error("No se pudo verificar el catálogo autorizado");
  if((catalog||[]).length>0&&!catalog?.some((x:any)=>x.material_id===input.material_id&&x.authorized))throw new Error("Este material no está autorizado en el catálogo del cliente");

  let q=supabase.from("contract_materials").select("*").eq("contract_id",input.contract_id).eq("material_id",input.material_id);
  q=input.installation_id?q.eq("installation_id",input.installation_id):q.is("installation_id",null);
  const {data:existing,error:existingError}=await q.maybeSingle();if(existingError)throw Error("No se pudo verificar el máximo vigente");
  let effective=existing;
  if(!effective&&input.installation_id){const inherited=await supabase.from("contract_materials").select("*").eq("contract_id",input.contract_id).eq("material_id",input.material_id).is("installation_id",null).maybeSingle();if(inherited.error)throw Error("No se pudo verificar el máximo heredado");effective=inherited.data;}
  const nextQty=input.assigned?nonnegativeConfiguration(input.authorized_qty,"Máximo mensual autorizado"):0;
  const nextHistorical=input.historical_reference_qty===undefined?(existing?.source_quantity==null?null:Number(existing.source_quantity)):input.historical_reference_qty===null?null:nonnegativeConfiguration(input.historical_reference_qty,"Referencia histórica");
  const changedQty=Boolean(effective&&Number(effective.authorized_qty||0)!==nextQty);
  const changedHistorical=Boolean((existing?.source_quantity==null?null:Number(existing.source_quantity))!==nextHistorical);
  if(changedHistorical&&!["Admin Total","Gerencia"].includes(profile.role))throw new Error("Solo Gerencia o Admin Total puede modificar la referencia histórica");
  

  const pv=({Mensual:1,Bimensual:2,Trimestral:3,Cuatrimestral:4,Semestral:6} as Record<string,number>)[input.period_type||""]||null;
  const changedPeriod=Boolean(effective&&pv&&Number(effective.campaign_quantity_span_months||0)!==pv);
  const changedAssignment=Boolean(effective&&Boolean(effective.authorized)!==Boolean(input.assigned));
  if((changedQty||changedHistorical||changedPeriod||changedAssignment)&&!String(input.override_reason||"").trim())throw new Error("Indica el motivo del ajuste");
  if(input.period_type&&input.period_type!=="Mensual")throw Error("La configuración nueva usa máximo mensual autorizado; define la cobertura en la campaña.");
  if(nextQty>0&&(!existing||changedQty)&&!pv)throw Error("Confirma la vigencia antes de guardar el nuevo máximo.");
  if(pv){const {error:periodError}=await supabase.from("contract_materials").select("campaign_quantity_span_months").limit(0);if(periodError)throw Error("El guardado de la vigencia todavía no está habilitado.");}
  const {data,error}=await supabase.rpc("save_client_profile_material_config",{
    p_contract_id:input.contract_id,
    p_installation_id:input.installation_id,
    p_material_id:input.material_id,
    p_assigned:Boolean(input.assigned),
    p_authorized_qty:nextQty,
    p_period_type:input.period_type||null,
    p_period_value:pv,
    p_quantity_limit:input.period_type?nextQty:null,
    p_net_amount_limit:null,
    p_coverage_status:input.assigned?"included":"not_included",
    p_notes:input.notes||null
  });
  if(error||!data?.ok)throw new Error(error?.message||"El máximo no se guardó");
  if(pv&&Number(data.assignment?.campaign_quantity_span_months)!==pv)throw new Error("No se pudo confirmar la vigencia guardada.");

  let savedQuery=supabase.from("contract_materials").select("id,authorized,authorized_qty,source_quantity,source_reference").eq("contract_id",input.contract_id).eq("material_id",input.material_id);
  savedQuery=input.installation_id?savedQuery.eq("installation_id",input.installation_id):savedQuery.is("installation_id",null);
  const {data:saved}=await savedQuery.maybeSingle();
  if(changedHistorical&&saved?.id){
    const {error:refError}=await supabase.from("contract_materials").update({source_quantity:nextHistorical,source_reference:nextHistorical==null?null:"Referencia manual Gerencia",updated_at:new Date().toISOString()}).eq("id",saved.id);
    if(refError)throw new Error(refError.message);
  }
  if(changedQty||changedHistorical||changedPeriod||changedAssignment){const {error:auditError}=await supabase.from("activity_log").insert({
    actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Perfil de materiales",
    action:changedHistorical?"Ajustar referencia histórica / máximo":"Ajustar máximo autorizado",
    entity_table:"contract_materials",entity_id:saved?.id||existing?.id,old_data:{contract_id:input.contract_id,installation_id:input.installation_id,material_id:input.material_id,authorized:effective?.authorized,authorized_qty:effective?.authorized_qty??null,period_months:effective?.campaign_quantity_span_months??null,historical_reference_qty:effective?.source_quantity??null},
    new_data:{contract_id:input.contract_id,installation_id:input.installation_id,material_id:input.material_id,authorized:Boolean(input.assigned),authorized_qty:nextQty,period_months:pv??effective?.campaign_quantity_span_months??null,historical_reference_qty:nextHistorical},observation:String(input.override_reason||"").trim()
  });if(auditError)throw Error("El máximo se guardó, pero la auditoría no se pudo confirmar. Recarga y verifica antes de repetir.");}
  revalidatePath("/");
  return data;
}

export async function clearInstallationMaterialException(contractId:string,installationId:string,materialId:string){
  const {supabase}=await allowedContext();
  if(!contractId||!installationId||!materialId)throw new Error("Datos incompletos");
  const {error}=await supabase.rpc("clear_installation_material_exception",{p_contract_id:contractId,p_installation_id:installationId,p_material_id:materialId});
  if(error)throw new Error(error.message);
  revalidatePath("/");
  return{ok:true};
}

export async function loadInstallationMaterialProfile(contractId:string,installationId:string){return loadMaterialProfile(contractId,installationId);}
export async function saveInstallationMaterialConfig(input:Omit<SaveInput,"installation_id">&{installation_id:string}){return saveMaterialProfileConfig(input);}

export async function saveContractMatrixQuantities(input:{contract_id:string;material_id:string;changes:{installation_id:string;quantity:number|null;periodMonths?:number|null}[];reason:string;registerGeneral?:boolean}){
 const {supabase,user,profile}=await allowedContext();
 if((!input.changes.length&&!input.registerGeneral)||!input.reason.trim())throw new Error("Indica el motivo del ajuste");
 const matrix=await loadContractMaterialMatrix(input.contract_id);
 if(!matrix.catalogMaterials.some(m=>m.id===input.material_id))throw new Error("Material no autorizado");
 const valid=new Set(matrix.installations.map(i=>i.id)),seen=new Set<string>();
 if(input.changes.some(c=>Number(c.quantity)>0)&&!matrix.periodsAvailable)throw Error("El guardado de la vigencia todavía no está habilitado.");
 for(const c of input.changes){if(Number(c.quantity)>0&&Number(c.periodMonths)!==1)throw new Error("El máximo autorizado se configura para un mes.");if(!valid.has(c.installation_id)||seen.has(c.installation_id)||c.quantity!==null&&(!Number.isFinite(c.quantity)||c.quantity<0))throw new Error("Cantidad o instalación inválida");seen.add(c.installation_id);}
 const {data:rows,error}=await supabase.from("contract_materials").select("*").eq("contract_id",input.contract_id).eq("material_id",input.material_id);
 if(error)throw error;
 // Persist membership separately from quantity. Never assign a positive maximum to other sites.
 const general=(rows||[]).find(r=>!r.installation_id);
 if(input.registerGeneral&&!isIncludedAssignment(general)){
  const {data,error:generalError}=await supabase.rpc("save_client_profile_material_config",{p_contract_id:input.contract_id,p_installation_id:null,p_material_id:input.material_id,p_assigned:true,p_authorized_qty:0,p_period_type:null,p_period_value:null,p_quantity_limit:null,p_net_amount_limit:null,p_coverage_status:"included",p_notes:general?.notes??null});
  if(generalError||!data?.ok)throw Error(generalError?.message||"No se confirmó el material general");
 }
 const {data:limits,error:limitError}=await supabase.from("contract_limits").select("installation_id,period_type,period_value,quantity_limit,net_amount_limit").eq("contract_id",input.contract_id).eq("material_id",input.material_id).eq("active",true);
 if(limitError)throw limitError;
 for(const c of input.changes){
  const existing=(rows||[]).find(r=>r.installation_id===c.installation_id);
  const inherited=(rows||[]).find(r=>!r.installation_id);
  const base=existing||inherited;
  const limit=(limits||[]).find(r=>r.installation_id===c.installation_id)||(limits||[]).find(r=>!r.installation_id);
  const assigned=c.quantity!==null;
  const span=Number(c.quantity)>0?Number(c.periodMonths):null;
  const spanLabel=span==null?null:({1:"Mensual",2:"Bimensual",3:"Trimestral",4:"Cuatrimestral",6:"Semestral"} as Record<number,string>)[span]||`${span} meses`;
  const {data:result,error:saveError}=await supabase.rpc("save_client_profile_material_config",{
   p_contract_id:input.contract_id,p_installation_id:c.installation_id,p_material_id:input.material_id,p_assigned:assigned,p_authorized_qty:c.quantity??0,
   p_period_type:spanLabel,p_period_value:span,p_quantity_limit:span!=null?c.quantity:null,p_net_amount_limit:limit?.net_amount_limit??base?.net_limit??null,p_coverage_status:assigned?"included":"not_included",p_notes:base?.notes??null
  });
  if(saveError||!result?.ok)throw new Error(saveError?.message||"El máximo no se guardó");
  if(span!==null&&Number(result.assignment?.campaign_quantity_span_months)!==span)throw new Error("No se pudo confirmar la vigencia guardada.");
  const {error:auditError}=await supabase.from("activity_log").insert({actor_id:user.id,actor_name:profile.full_name||profile.email,module:"Perfil de materiales",action:"Ajustar máximo desde matriz",entity_table:"contract_materials",old_data:{contract_id:input.contract_id,installation_id:c.installation_id,material_id:input.material_id,authorized_qty:base?.authorized_qty??null,period_months:base?.campaign_quantity_span_months??null},new_data:{contract_id:input.contract_id,installation_id:c.installation_id,material_id:input.material_id,authorized_qty:c.quantity,period_months:span,authorized:assigned},observation:input.reason.trim()});
  if(auditError)throw new Error("Cantidad guardada; error en auditoría: "+auditError.message);
 }
 revalidatePath("/");
 return{ok:true};
}

export async function syncOpenCampaignMaterials(input:{contractId?:string;campaignId?:string}){
 const {supabase}=await allowedContext();
 const {data,error}=await supabase.rpc("sync_monthly_campaign_plan_v1",{p_contract:input.contractId||null,p_campaign:input.campaignId||null});
 if(error)return {ok:false,message:"No se pudo actualizar la campaña: "+error.message};
 const r=data as {updated:number;blocked:number;legacy:number;unchanged:number};
 revalidatePath("/");
 return {ok:true,message:[r.updated+" instalaciones actualizadas",r.unchanged+" sin cambios",r.blocked?r.blocked+" protegidas (conteo confirmado, documentos asociados o configuración vacía); requieren revisión":"",r.legacy?r.legacy+" de campañas anteriores conservadas":""].filter(Boolean).join(" · ")};
}

/** Consulta sólo los cambios del máximo pertenecientes a la ficha y material autorizados. */
export async function loadMaterialMaximumChanges(contractId:string,installationId:string|null,materialId:string){
 const {supabase}=await allowedContext();
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(contractId)||!uuid.test(materialId)||(installationId&&!uuid.test(installationId)))throw Error("Identificación de material inválida");
 const contract=await supabase.from("contracts").select("id").eq("id",contractId).eq("active",true).single();
 if(contract.error||!contract.data)throw Error("Contrato no disponible");
 if(installationId){const site=await supabase.from("installations").select("id").eq("id",installationId).eq("contract_id",contractId).single();if(site.error||!site.data)throw Error("Instalación ajena al contrato");}
 const material=await supabase.from("materials").select("id").eq("id",materialId).single();if(material.error||!material.data)throw Error("Material no disponible");
 const assignments=await supabase.from("contract_materials").select("id,installation_id").eq("contract_id",contractId).eq("material_id",materialId);
 if(assignments.error)throw Error("No se pudo identificar el registro del máximo");
 const local=(assignments.data||[]).filter(r=>installationId?r.installation_id===installationId:!r.installation_id);
 const inherited=installationId&&!local.length?(assignments.data||[]).filter(r=>!r.installation_id):[];
 const ids=[...local,...inherited].map(r=>String(r.id));
 const columns="id,created_at,actor_name,entity_id,old_data,new_data,observation,action";
 const log=()=>supabase.from("activity_log").select(columns).eq("entity_table","contract_materials").eq("module","Perfil de materiales");
 const direct=ids.length?await log().in("entity_id",ids).order("created_at",{ascending:false}).limit(101):{data:[],error:null};
 const contextual=installationId?await log().eq("new_data->>installation_id",installationId).eq("new_data->>material_id",materialId).order("created_at",{ascending:false}).limit(101):await log().eq("new_data->>contract_id",contractId).eq("new_data->>material_id",materialId).is("new_data->>installation_id",null).order("created_at",{ascending:false}).limit(101);
 if(direct.error||contextual.error)throw Error("No se pudo consultar la auditoría de este máximo.");
 if((direct.data||[]).length>100||(contextual.data||[]).length>100)throw Error("La auditoría supera 100 registros; requiere una consulta por período.");
 const rows=new Map<string,any>();
 for(const r of [...(direct.data||[]),...(contextual.data||[])]){const info=r.new_data||{};if(info.contract_id&&info.contract_id!==contractId)continue;rows.set(String(r.id),r);}
 const quantity=(v:unknown)=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))?Number(v):null;
 return [...rows.values()].sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||""))).map(r=>({id:String(r.id),at:r.created_at?String(r.created_at):null,actor:String(r.actor_name||"Usuario no registrado"),oldQty:quantity(r.old_data?.authorized_qty),newQty:quantity(r.new_data?.authorized_qty),oldPeriod:quantity(r.old_data?.period_months??r.old_data?.campaign_quantity_span_months),newPeriod:quantity(r.new_data?.period_months??r.new_data?.campaign_quantity_span_months),reason:String(r.observation||""),scope:inherited.some(a=>a.id===r.entity_id)?"Máximo general del contrato":installationId?"Máximo de instalación":"Máximo general del contrato"}));
}
