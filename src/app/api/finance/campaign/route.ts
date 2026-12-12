import {NextRequest,NextResponse} from "next/server";
import {financeSnapshotColumns} from "@/lib/dispatch-finance-cost";
import {createClient} from "@/lib/supabase/server";
import {campaignFinance} from "@/lib/campaign-finance-reference";
export async function GET(req:NextRequest){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return NextResponse.json({error:"Sesión no válida"},{status:401});
 const {data:p}=await db.from("user_profiles").select("active,role").eq("id",user.id).single();if(!p?.active||!["Admin Total","Gerencia","Admin","Finanzas"].includes(p.role))return NextResponse.json({error:"Sin permisos financieros"},{status:403});
 const id=req.nextUrl.searchParams.get("campana")||"";if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"Campaña inválida"},{status:400});
 const [c,l,d]=await Promise.all([
  db.from("campaigns").select("id,label").eq("id",id).single(),
  db.from("campaign_installations").select("installation_id,installations(contract_id,contracts(name,net_budget,clients(legal_name)))",{count:"exact"}).eq("campaign_id",id),
  db.from("dispatches").select(`id,campaign_id,installation_id,status,delivered_at,observations,dispatch_lines(material_id,delivered_qty,${financeSnapshotColumns})`,{count:"exact"}).or("campaign_id.eq."+id+",observations.ilike.%CAMPAÑA:"+id+"%").not("delivered_at","is",null)
 ]);
 if(c.error||!c.data||l.error||d.error||l.count!==l.data?.length||d.count!==d.data?.length)return NextResponse.json({error:"Consulta incompleta: no se muestran importes parciales"},{status:503});
 return NextResponse.json({rows:campaignFinance(c.data.label,id,l.data||[],d.data||[])});
}
