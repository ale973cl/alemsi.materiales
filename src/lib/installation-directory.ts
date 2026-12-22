import type {ContactRow} from "@/components/modules/InstallationContacts";
export async function loadInstallationDirectory(supabase:any):Promise<{rows:ContactRow[];error:any}>{
 const {data,error}=await supabase.from("installations").select("id,name,address,region,commune,city,responsible_contact:base_data->responsible_contact,contracts!inner(id,name,active,clients!inner(id,legal_name,active))").eq("active",true).eq("contracts.active",true).eq("contracts.clients.active",true).order("name").limit(2000);
 const rows=(data||[]).map((i:any)=>{const c=Array.isArray(i.contracts)?i.contracts[0]:i.contracts;const client=Array.isArray(c?.clients)?c.clients[0]:c?.clients;return{id:i.id,name:i.name,client:client?.legal_name||"",clientId:client?.id||"",contract:c?.name||"",address:i.address,commune:i.commune||i.city,region:i.region,contact:i.responsible_contact||null};});
 return {rows,error};
}
