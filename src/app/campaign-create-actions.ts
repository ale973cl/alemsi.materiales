"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {campaignCoverage,validMonths} from "@/lib/campaign-plan";
import {siteCampaignSpans,supportsCampaignCoverage,type InstallationPeriodAssignment} from "@/lib/campaign-installation-period";

export type CampaignCreateResult = { ok: boolean; message: string };

async function periodRows(db:Awaited<ReturnType<typeof createClient>>,contractIds:string[]){
 const list:InstallationPeriodAssignment[]=[];
 if(!contractIds.length)return list;
 for(let start=0;;start+=500){
  const {data,error}=await db.from("contract_materials").select("id,contract_id,installation_id,material_id,authorized,authorized_qty,coverage_status,campaign_quantity_span_months,materials(active)").in("contract_id",contractIds).order("updated_at",{ascending:true,nullsFirst:true}).order("id",{ascending:false}).range(start,start+499);
  if(error)throw Error(error.code==="42703"?"El Preview todavía no puede leer las periodicidades: falta habilitarlas en la base.":"No se pudieron verificar las periodicidades de las instalaciones.");
  list.push(...((data||[]) as InstallationPeriodAssignment[]));if((data?.length||0)<500)break;
 }
 return list;
}
const rowsByContract=(rows:InstallationPeriodAssignment[])=>{const map=new Map<string,InstallationPeriodAssignment[]>();for(const row of rows){const list=map.get(row.contract_id)||[];list.push(row);map.set(row.contract_id,list)}return map};

export async function loadInstallationCampaignPeriods(){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();
 if(!user)return {periods:{},error:"La sesión expiró."};
 const {data:p}=await db.from("user_profiles").select("role,active").eq("id",user.id).single();
 if(!p?.active||!["Admin Total","Gerencia","Admin","Operaciones"].includes(p.role))return {periods:{},error:"Sin permiso para consultar periodicidades."};
 const {data,error,count}=await db.from("installations").select("id,contract_id,contracts!inner(active)",{count:"exact"}).eq("active",true).eq("contracts.active",true);
 if(error||count!==data?.length)return {periods:{},error:"No se pudo consultar la lista completa de instalaciones."};
 try{
  const grouped=rowsByContract(await periodRows(db,[...new Set((data||[]).map(s=>String(s.contract_id)))]));
  return {periods:Object.fromEntries((data||[]).map(s=>[s.id,siteCampaignSpans(grouped.get(s.contract_id)||[],s.id)])),error:null};
 }catch(e){return {periods:{},error:e instanceof Error?e.message:"No se pudieron consultar las periodicidades."};}
}

export async function createRegionalCampaign(formData: FormData):Promise<CampaignCreateResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return {ok:false,message:"La sesión expiró. Inicia sesión nuevamente."};

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("role,active")
    .eq("id", user.id)
    .single();
  if (!profile?.active || !["Admin Total", "Gerencia", "Admin", "Operaciones"].includes(profile.role)) return {ok:false,message:"No tienes permisos para crear campañas."};

  const name = String(formData.get("name") || "").trim();
  const months=validMonths(formData.get("months"));
  const mode=String(formData.get("mode")||"survey");
  const planningLeadDays=Number(formData.get("lead_days")||30);
  const coverageStartMonth=String(formData.get("coverage_start_month")||"");
  const coverage=campaignCoverage(coverageStartMonth,months);
  const deliveryTemplate = String(formData.get("delivery_template") || "Entrega materiales {PERIODO} · {CLIENTE} · {INSTALACION}").trim();
  const installationIds = [...new Set(formData.getAll("installation_ids").map(value => String(value)).filter(Boolean))];
  if(!coverage)return {ok:false,message:"Selecciona el mes de inicio de cobertura."};
  const {error:periodNotEnabled}=await supabase.from("contract_materials").select("campaign_quantity_span_months").limit(0);
  if(periodNotEnabled)return {ok:false,message:"La programación con vigencia aún no está habilitada en la base de este Preview."};
  if (!name || !months || months > 4 || !["direct","survey"].includes(mode) || !Number.isInteger(planningLeadDays)||planningLeadDays<1||planningLeadDays>90||!installationIds.length) return {ok:false,message:"Completa el nombre, la periodicidad y selecciona instalaciones."};

  const { data: installations, error: installationError } = await supabase
    .from("installations")
    .select("id,name,contract_id,region,contracts!inner(id,client_id,active)")
    .in("id", installationIds)
    .eq("active", true)
    .eq("contracts.active", true);

  if (installationError || !installations?.length || installations.length !== installationIds.length) return {ok:false,message:"Hay instalaciones inactivas o no disponibles. Actualiza la lista e inténtalo nuevamente."};

  // El esquema actual guarda un único contract_id en campaigns. Impedir una
  // campaña multicontrato hasta que sus consultas y abastecimiento soporten
  // explícitamente el contrato de cada instalación; guardar el primero
  // produciría órdenes y consolidaciones vinculadas al contrato equivocado.
  const contractIds = [...new Set(installations.map((item: any) => String(item.contract_id)))];
  try{
    const groups=rowsByContract(await periodRows(supabase,contractIds));
    for(const site of installations){
      const spans=siteCampaignSpans(groups.get(site.contract_id)||[],site.id);
      if(!spans.length)return {ok:false,message:`${site.name}: no tiene materiales autorizados en la matriz.`};
      if(!supportsCampaignCoverage(spans,months))return {ok:false,message:`${site.name}: tiene cantidades autorizadas para otro período. Revisa la matriz antes de guardar.`};
    }
  }catch(e){return {ok:false,message:e instanceof Error?e.message:"No se pudieron verificar las periodicidades."};}
  // Una campaña puede agrupar instalaciones de múltiples contratos.
  // En ese caso el contrato se resuelve por instalación; no se asigna
  // arbitrariamente el primero a toda la campaña.
  // El RPC determina el contrato único y aplica el bloqueo transaccional.

  // La unidad protegida es la instalación: un cliente puede tener varias campañas activas,
  // pero la misma instalación nunca puede estar simultáneamente en dos campañas abiertas.
  const { data: occupied, error: occupiedError } = await supabase
    .from("campaign_installations")
    .select("installation_id,campaigns!inner(id,status)")
    .in("installation_id", installationIds)
    .eq("campaigns.status", "Abierta");
  if (occupiedError) return {ok:false,message:"No se pudo verificar la disponibilidad de instalaciones. Inténtalo nuevamente."};
  if (occupied?.length) return {ok:false,message:`${occupied.length} instalación(es) ya pertenecen a otra campaña abierta. Actualiza la lista antes de continuar.`};

  const clientIds = [...new Set(installations.map((item: any) => item.contracts?.client_id).filter(Boolean))];
  const regions = [...new Set(installations.map((item: any) => String(item.region || "Sin región").trim()))];
  const label = {
    name,months,mode,planningLeadDays,coverageStartMonth,
    coverageEndMonth:coverage.endMonth,
    deliveryPeriod:coverage.label,
    deliveryTemplate: deliveryTemplate || "Entrega materiales {PERIODO} · {CLIENTE} · {INSTALACION}",
    clientCount: clientIds.length,
    regionCount: regions.length,
    regions,
  };

  const {data:campaignId,error}=await supabase.rpc("create_monthly_campaign_v1",{p_label:label,p_installations:installationIds});
  if(error||!campaignId){let message=error?.message||"No se pudo crear la campaña mensual. No se guardaron registros parciales.";for(const site of installations)message=message.replaceAll(site.id,site.name||"Instalación seleccionada");return {ok:false,message};}
  revalidatePath("/");
  return {ok:true,message:"Campaña creada correctamente con " + installations.length + " instalaciones. "+(mode==="direct"?"Requerimientos enviados al consolidado.":"Programación congelada para levantamiento.")};
}
