import {NextResponse} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {inventoryBalance} from "@/lib/campaign-dispatch-balance";
export async function GET(){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:"Sesión no válida"},{status:401});
 const {data:profile}=await supabase.from("user_profiles").select("role,active").eq("id",user.id).single();if(!profile?.active)return NextResponse.json({error:"Perfil no habilitado"},{status:403});
 const [catalog,movements,dispatches]=await Promise.all([
 supabase.from("materials").select("id,name,family,presentation,unit,supplier_code,current_net_price",{count:"exact"}).eq("active",true).order("name"),
 supabase.from("inventory_movements").select("material_id,signed_quantity,movement_type,dispatch_line_id",{count:"exact"}),
 supabase.from("dispatches").select("status,dispatch_lines(id,material_id,required_qty,pending_qty)",{count:"exact"}).neq("status","Anulado")
 ]);
 if([catalog,movements,dispatches].some(r=>r.error||r.count!==r.data?.length))return NextResponse.json({error:"Consulta de inventario incompleta"},{status:503});
 const {ledger,stock,reserved,unverified}=inventoryBalance(movements.data||[],dispatches.data||[]);
 const materials=(catalog.data||[]).map(m=>({...m,stock:ledger.get(m.id)||0,unverified:unverified.get(m.id)||0,available:(stock.get(m.id)||0)-(reserved.get(m.id)||0)}));
 return NextResponse.json({materials,reserved:Object.fromEntries(reserved)},{headers:{"Cache-Control":"private, no-store"}});
}
