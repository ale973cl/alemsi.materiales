import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";

export async function GET(){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return NextResponse.json({error:"No autenticado"},{status:401});
 const {data,error}=await supabase.from("delivery_routes").select("id,route_name,planned_date,status,preparation_assignee_id,delivery_assignee_id,created_at,prepared_at,prepared_by,preparation_assignee:user_profiles!delivery_routes_preparation_assignee_id_fkey(id,full_name,email),delivery_assignee:user_profiles!delivery_routes_delivery_assignee_id_fkey(id,full_name,email),creator:user_profiles!delivery_routes_created_by_fkey(id,full_name,email),prepared_by_profile:user_profiles!delivery_routes_prepared_by_fkey(id,full_name,email),started_by_profile:user_profiles!delivery_routes_started_by_fkey(id,full_name,email),delivery_route_dispatches(id,dispatch_id,delivery_order,load_order,dispatches(id,campaign_id,status,internal_number,guide_number,observations,delivered_at,recipient_signature,campaigns(label),installations(id,name,address,region,city,commune,contracts(id,name,clients(id,legal_name))),dispatch_lines(id,material_id,required_qty,delivered_qty,pending_qty,materials(id,name,family,presentation,unit,supplier_code))))").order("planned_date",{ascending:true}).order("created_at",{ascending:true});
 if(error)return NextResponse.json({error:error.message},{status:500});
 // Saldo ya derivado a guía complementaria: la parada no debe volver a ofrecer "Completar entrega".
 const partialIds=(data||[]).flatMap((r:any)=>(r.delivery_route_dispatches||[]).map((x:any)=>x.dispatches).filter((d:any)=>d?.status==="Entrega parcial").map((d:any)=>d.id));
 if(partialIds.length){
  const {data:children}=await supabase.from("dispatches").select("id,parent_dispatch_id,internal_number,guide_number,status").in("parent_dispatch_id",partialIds).neq("status","Anulado");
  const byParent=new Map((children||[]).map((c:any)=>[String(c.parent_dispatch_id),c]));
  for(const r of (data||[]) as any[])for(const x of r.delivery_route_dispatches||[])if(x.dispatches&&byParent.has(String(x.dispatches.id)))x.dispatches.complementary=byParent.get(String(x.dispatches.id));
 }
 return NextResponse.json({routes:data||[]});
}