import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import SimpleMaterialWorkspace from "@/components/SimpleMaterialWorkspace";
import "./simple.css";
import "./planning.css";
import "./tag-picker.css";
export const dynamic="force-dynamic";
export default async function SimplePage(){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)redirect("/login");
 const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name").eq("id",user.id).single();
 if(!profile?.active)return <main style={{padding:24}}>Usuario sin acceso habilitado.</main>;
 if(!["Admin Total","Gerencia","Admin","Bodega"].includes(profile.role))return <main style={{padding:24}}>Este perfil no tiene acceso a la nueva matriz.</main>;
 const {data,error}=await supabase.from("clients").select("id,legal_name,rut,contracts(id,name,code,net_budget,active,installations(id,name,active))").eq("active",true).order("legal_name").limit(250);
 if(error)return <main style={{padding:24}}>No se pudieron cargar clientes: {error.message}</main>;
 const groups=(data||[]).map((cl:any)=>({id:String(cl.id),name:String(cl.legal_name),rut:cl.rut?String(cl.rut):null,contracts:(cl.contracts||[]).filter((c:any)=>c.active).map((c:any)=>({id:String(c.id),name:String(c.name),code:c.code||null,budget:c.net_budget===null?null:Number(c.net_budget),installations:(c.installations||[]).filter((s:any)=>s.active).length}))})).filter((g:any)=>g.contracts.length);
 return <div className="simpleVersion"><header className="simpleVersionTop"><div><strong>ALEMSI</strong><span>Materiales · Versión simplificada</span></div><Link href="/">Sistema actual</Link></header><SimpleMaterialWorkspace groups={groups} role={String(profile.role)} writable={process.env.ALEMSI_SIMPLE_TEST_DB==="true"&&process.env.VERCEL_ENV!=="production"}/></div>;
}
