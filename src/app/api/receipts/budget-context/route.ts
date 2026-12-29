import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {canViewReceiptBudget,receiptBudgetContext} from "@/lib/receipt-budget-context";
const response=(body:any,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(req:NextRequest){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return response({error:"No autorizado"},401);
 const {data:p}=await db.from("user_profiles").select("active,role").eq("id",user.id).single();if(!p?.active||!canViewReceiptBudget(p.role))return response({error:"Sin permisos financieros"},403);
 const id=req.nextUrl.searchParams.get("oc")||"";if(!uuid.test(id))return response({error:"OC inválida"},400);
 const {data:order,error}=await db.from("purchase_orders").select("order_type,supply_run_id,supply_runs(campaign_id,contract_id)").eq("id",id).maybeSingle();
 if(error||!order)return response({status:"unavailable"});
 if(!order.supply_run_id&&order.order_type==="Libre")return response({status:"unlinked"});
 const run=Array.isArray(order.supply_runs)?order.supply_runs[0]:order.supply_runs;
 if(!run?.campaign_id||!run?.contract_id||!uuid.test(run.campaign_id))return response({status:"unavailable"});
 const [c,l,d,k]=await Promise.all([
  db.from("campaigns").select("id,label").eq("id",run.campaign_id).single(),
  db.from("campaign_installations").select("installation_id,installations(contract_id,contracts(name,net_budget,clients(legal_name)))",{count:"exact"}).eq("campaign_id",run.campaign_id),
  db.from("dispatches").select("id,campaign_id,installation_id,status,delivered_at,observations,dispatch_lines(material_id,delivered_qty,materials(current_net_price))",{count:"exact"}).or("campaign_id.eq."+run.campaign_id+",observations.ilike.%CAMPAÑA:"+run.campaign_id+"%").not("delivered_at","is",null),
  db.from("contracts").select("rules").eq("id",run.contract_id).single()
 ]);
 if(c.error||!c.data||k.error||!k.data||k.data.rules?.material_budget_configured===false||l.error||d.error||l.count!==l.data?.length||d.count!==d.data?.length)return response({status:"unavailable"});
 return response(receiptBudgetContext(c.data.label,run.campaign_id,run.contract_id,l.data||[],d.data||[]));
}
