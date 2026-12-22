import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import InstallationContacts from "@/components/modules/InstallationContacts";
export default async function ContactsPage({searchParams}:{searchParams:Promise<{from?:string;installation?:string;client?:string;mode?:string}>}){
 const params=await searchParams,s=await createClient(),{data:{user}}=await s.auth.getUser();
 if(!user)redirect("/login");
 const {data:profile}=await s.from("user_profiles").select("role,active").eq("id",user.id).maybeSingle();
 if(!profile?.active)redirect("/");
 const canEdit=["Admin Total","Admin","Gerencia","Supervisora"].includes(profile.role),directory=params.mode==="directory";
 if(!directory&&!canEdit)redirect("/");
 const {data,error}=await s.from("installations").select("id,name,address,region,commune,city,responsible_contact:base_data->responsible_contact,contracts!inner(id,name,active,clients!inner(id,legal_name,active))").eq("active",true).eq("contracts.active",true).eq("contracts.clients.active",true).order("name").limit(2000);
 const rows=(data||[]).map((i:any)=>{const c=Array.isArray(i.contracts)?i.contracts[0]:i.contracts;const client=Array.isArray(c?.clients)?c.clients[0]:c?.clients;return{id:i.id,name:i.name,client:client?.legal_name||"",clientId:client?.id||"",contract:c?.name||"",address:i.address,commune:i.commune||i.city,region:i.region,contact:i.responsible_contact?(canEdit?i.responsible_contact:{name:i.responsible_contact.name,phone:i.responsible_contact.phone,email:i.responsible_contact.email}):null};});
 const back=directory?"/":params.from==="terreno"?"/terreno":"/?vista=clientes";
 return <main className="fieldDispatch" style={{maxWidth:900,margin:"0 auto"}}>
  <header className="fieldHeader"><div><small>ALEMSI MATERIALES</small><h1>{directory?"Directorio de instalaciones":"Actualizar contactos"}</h1></div><Link href={back}>← Volver</Link></header>
  {error?<p role="alert">No se pudieron cargar las instalaciones autorizadas.</p>:<InstallationContacts rows={rows} initialId={params.installation} initialClient={params.client} directory={directory} canEdit={canEdit}/>}
 </main>;
}
