import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {loadCampaignSupplyBalance} from "@/lib/load-campaign-supply-balance";
export async function GET(req:NextRequest){
 const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return NextResponse.json({error:"Sesión no válida"},{status:401});
 const {data:p}=await db.from("user_profiles").select("active,role").eq("id",user.id).single();if(!p?.active||!["Admin Total","Gerencia","Admin"].includes(p.role))return NextResponse.json({error:"Sin permisos de abastecimiento"},{status:403});
 const id=req.nextUrl.searchParams.get("campana")||"";if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"Campaña inválida"},{status:400});
 try{const {data:campaign,error}=await db.from("campaigns").select("id,status").eq("id",id).single();if(error||!campaign)return NextResponse.json({error:"Campaña no disponible"},{status:404});if(campaign.status!=="Abierta")return NextResponse.json({error:"Campaña cerrada. Consulta su historial."},{status:409});return NextResponse.json({rows:await loadCampaignSupplyBalance(db,id)})}catch(e:any){return NextResponse.json({error:e.message||"No se pudo calcular la compra requerida"},{status:503})}
}
