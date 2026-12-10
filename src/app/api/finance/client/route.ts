import {NextRequest,NextResponse} from "next/server";
import {financeSnapshotColumns} from "@/lib/dispatch-finance-cost";
import {createClient} from "@/lib/supabase/server";
import {buildClientFinanceReport,buildMonthlyBudgetSummary} from "@/lib/finance-client-report";
import {santiagoDate} from "@/lib/central-calendar";
const check=(r:any)=>{if(r.error||r.count!==r.data?.length)throw Error("Consulta incompleta; no se muestran totales parciales");return r.data||[]};
export async function GET(req:NextRequest){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return NextResponse.json({error:"Sesión no válida"},{status:401});
 const {data:p}=await db.from("user_profiles").select("active,role").eq("id",user.id).single();if(!p?.active||!["Admin Total","Gerencia","Admin","Finanzas"].includes(p.role))return NextResponse.json({error:"Sin permisos financieros"},{status:403});
 const id=req.nextUrl.searchParams.get("cliente")||"";if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return NextResponse.json({error:"Cliente inválido"},{status:400});
 try{
  const contracts=check(await db.from("contracts").select("id,name,net_budget",{count:"exact"}).eq("client_id",id));if(!contracts.length)return NextResponse.json({campaigns:[]});
  const sites=check(await db.from("installations").select("id,name,contract_id",{count:"exact"}).in("contract_id",contracts.map((c:any)=>c.id)));if(!sites.length)return NextResponse.json({campaigns:[]});
  const ids=sites.map((s:any)=>s.id);
  const [m,s,d]=await Promise.all([
   db.from("campaign_installations").select("campaign_id,installation_id,status,campaigns(id,label,status,created_at)",{count:"exact"}).in("installation_id",ids),
   db.from("surveys").select("campaign_id,installation_id,status,survey_lines(material_id,authorized_qty,physical_remainder,shortage_qty,unit_net_price,materials(name,unit))",{count:"exact"}).in("installation_id",ids),
   db.from("dispatches").select(`id,campaign_id,installation_id,guide_number,internal_number,status,delivered_at,observations,dispatch_lines(material_id,required_qty,delivered_qty,materials(name),${financeSnapshotColumns})`,{count:"exact"}).in("installation_id",ids).neq("status","Anulado")
  ]);
  const campaigns=buildClientFinanceReport(contracts,sites,check(m),check(s),check(d),santiagoDate());
  return NextResponse.json({campaigns,monthlySummary:buildMonthlyBudgetSummary(campaigns)});
 }catch(e:any){return NextResponse.json({error:e.message||"No se pudo consultar el expediente"},{status:503})}
}
