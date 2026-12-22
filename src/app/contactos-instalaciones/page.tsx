import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import InstallationContacts from "@/components/modules/InstallationContacts";
import {loadInstallationDirectory} from "@/lib/installation-directory";
export default async function ContactsPage({searchParams}:{searchParams:Promise<{from?:string;installation?:string;client?:string;mode?:string}>}){
 const params=await searchParams,s=await createClient(),{data:{user}}=await s.auth.getUser();
 if(!user)redirect("/login");
 const {data:profile}=await s.from("user_profiles").select("role,active").eq("id",user.id).maybeSingle();
 if(!profile?.active)redirect("/");
 const canEdit=true,directory=params.mode==="directory";
 const {rows,error}=await loadInstallationDirectory(s);
 const back=directory?"/":params.from==="terreno"?"/terreno":"/?vista=clientes";
 return <main style={{maxWidth:1160,margin:"0 auto",padding:"clamp(12px,3vw,28px)",minHeight:"100vh"}}>
  <header style={{display:"flex",gap:12,justifyContent:"space-between",alignItems:"center",marginBottom:18,padding:"12px 16px",border:"1px solid #c8dce6",borderRadius:12,background:"white",flexWrap:"wrap"}}><div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}><img src="/alemsi-logo.png" alt="ALEMSI" width={100}/><div><small style={{fontSize:11,fontWeight:700,color:"#4d7488"}}>CONTACTOS · INSTALACIONES</small><h1 style={{margin:"4px 0",fontSize:"clamp(20px,3vw,26px)",color:"#0c3651"}}>{directory?"Directorio de instalaciones":"Actualizar contactos"}</h1></div></div><Link className="backButton" href={back}>← Volver</Link></header>
  {error?<p role="alert">No se pudieron cargar las instalaciones autorizadas.</p>:<InstallationContacts rows={rows} initialId={params.installation} initialClient={params.client} directory={directory} canEdit={canEdit} canOpenClient={["Admin Total","Gerencia","Admin"].includes(profile.role)}/>}
 </main>;
}
