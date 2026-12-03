"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {validMonths} from "@/lib/campaign-plan";

export type CampaignCreateResult = { ok: boolean; message: string };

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
  const deliveryPeriod = String(formData.get("delivery_period") || "").trim();
  const deliveryTemplate = String(formData.get("delivery_template") || "Entrega {PERIODO} · {INSTALACION}").trim();
  const installationIds = [...new Set(formData.getAll("installation_ids").map(value => String(value)).filter(Boolean))];
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(coverageStartMonth))return {ok:false,message:"Selecciona el mes de inicio de cobertura."};
  const {error:periodNotEnabled}=await supabase.from("contract_materials").select("campaign_quantity_span_months").limit(0);
  if(periodNotEnabled)return {ok:false,message:"La programación con vigencia aún no está habilitada en la base de este Preview."};
  if (!name || !months || !["direct","survey"].includes(mode) || !Number.isInteger(planningLeadDays)||planningLeadDays<1||planningLeadDays>90||!installationIds.length) return {ok:false,message:"Completa el nombre, la periodicidad y selecciona instalaciones."};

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
    deliveryPeriod,
    deliveryTemplate: deliveryTemplate || "Entrega {PERIODO} · {INSTALACION}",
    clientCount: clientIds.length,
    regionCount: regions.length,
    regions,
  };

  const {data:campaignId,error}=await supabase.rpc("create_monthly_campaign_v1",{p_label:label,p_installations:installationIds});
  if(error||!campaignId){let message=error?.message||"No se pudo crear la campaña mensual. No se guardaron registros parciales.";for(const site of installations)message=message.replaceAll(site.id,site.name||"Instalación seleccionada");return {ok:false,message};}
  revalidatePath("/");
  return {ok:true,message:"Campaña creada correctamente con " + installations.length + " instalaciones. "+(mode==="direct"?"Requerimientos enviados al consolidado.":"Programación congelada para levantamiento.")};
}
