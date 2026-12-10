"use server";
import {revalidatePath} from "next/cache";
import {createClient} from "@/lib/supabase/server";
import {normalizeBusinessCenterRut} from "@/lib/business-centers";
import {nonnegativeConfiguration} from "@/lib/material-profile-effective";

async function ctx(){const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Sesión no válida");const {data:profile}=await supabase.from("user_profiles").select("role,active,full_name,email").eq("id",user.id).single();if(!profile?.active||!["Admin Total","Gerencia"].includes(profile.role))throw new Error("No autorizado");return{supabase,user,profile};}
async function log(s:any,u:any,p:any,action:string,table:string,id:string,data:any){await s.from("activity_log").insert({actor_id:u.id,actor_name:p.full_name||p.email,module:"Clientes e instalaciones",action,entity_table:table,entity_id:id,new_data:data});}
const norm=(v:unknown)=>String(v??"").trim().toLocaleLowerCase("es-CL").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ");
const normRut=(v:unknown)=>String(v??"").replace(/[^0-9kK]/g,"").toUpperCase();


// Resolve selected centers on the server; an old unassigned label is not a center ID.
async function businessCenterFields(supabase:any,form:FormData){
 if(!form.has("business_center_id"))return form.has("business_center")?{business_center:String(form.get("business_center")||"").trim()||null}:{};
 const id=String(form.get("business_center_id")||"").trim();
 if(id==="conservar")return {};
 if(!id)return{business_center_id:null,business_center:null};
 if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))throw new Error("Centro de negocio inválido.");
 const {data,error}=await supabase.from("business_centers").select("id,name").eq("id",id).maybeSingle();
 if(error||!data)throw new Error("El centro de negocio ya no está disponible.");
 return{business_center_id:data.id,business_center:data.name};
}

export async function createBusinessCenter(formData:FormData){
 const {supabase,user,profile}=await ctx();
 const name=String(formData.get("name")||"").trim();
 const rut=normalizeBusinessCenterRut(formData.get("rut"));
 if(name.length<2||name.length>120||!rut)throw new Error("Ingresa un nombre y un RUT válido del titular.");
 const {data,error}=await supabase.from("business_centers").insert({name,rut}).select("id,name").single();
 if(error?.code==="23505")throw new Error("Ya hay un centro con ese RUT.");
 if(error||!data)throw new Error("No se pudo crear el centro de negocio.");
 await log(supabase,user,profile,"Crear centro de negocio","business_centers",data.id,{name:data.name});
 revalidatePath("/");
 return {ok:true};
}

export async function createClientContract(formData:FormData){const {supabase,user,profile}=await ctx();const legal_name=String(formData.get("legal_name")||"").trim(),rut=String(formData.get("rut")||"").trim()||null,name=String(formData.get("contract_name")||"").trim(),net_budget=nonnegativeConfiguration(String(formData.get("net_budget")||"0"),"Presupuesto mensual");if(!legal_name||!name)throw new Error("Cliente y contrato son obligatorios");const {data:all}=await supabase.from("clients").select("id,legal_name,rut");if(rut&&((all||[]).some((x:any)=>normRut(x.rut)===normRut(rut))))throw new Error("Ya existe un cliente con este RUT");if(!rut&&((all||[]).some((x:any)=>!x.rut&&norm(x.legal_name)===norm(legal_name))))throw new Error("Ya existe un cliente sin RUT con este mismo nombre");const {data:client,error}=await supabase.from("clients").insert({legal_name,rut,...await businessCenterFields(supabase,formData),active:true}).select("id,legal_name,rut,business_center").single();if(error)throw error;const {data:contract,error:ce}=await supabase.from("contracts").insert({client_id:client.id,name,net_budget,active:true}).select("id,name,net_budget").single();if(ce){await supabase.from("clients").update({active:false}).eq("id",client.id);throw ce;}await log(supabase,user,profile,"Crear cliente y contrato","clients",client.id,{client,contract});revalidatePath("/");}

export async function createContractForClient(formData:FormData){const {supabase,user,profile}=await ctx();const client_id=String(formData.get("client_id")||"").trim(),name=String(formData.get("contract_name")||"").trim(),code=String(formData.get("contract_code")||"").trim()||null,region=String(formData.get("region")||"").trim()||null,start_date=String(formData.get("start_date")||"").trim()||null,end_date=String(formData.get("end_date")||"").trim()||null,rawBudget=String(formData.get("net_budget")??"").trim(),net_budget=rawBudget===""?0:nonnegativeConfiguration(rawBudget,"Presupuesto mensual");if(!client_id||!name)throw new Error("Cliente y nombre del contrato/licitación son obligatorios");if(rawBudget!==""&&!Number.isFinite(Number(rawBudget)))throw new Error("El flujo económico debe ser numérico");const {data:client,error:clientError}=await supabase.from("clients").select("id,legal_name,rut,active").eq("id",client_id).single();if(clientError||!client)throw new Error("Cliente no encontrado");if(!client.active)throw new Error("No se puede agregar un contrato a un cliente desactivado");const {data:existing,error:existingError}=await supabase.from("contracts").select("id,name,code,active").eq("client_id",client_id);if(existingError)throw existingError;const duplicate=(existing||[]).find((x:any)=>norm(x.name)===norm(name)||(code&&x.code&&norm(x.code)===norm(code)));if(duplicate)throw new Error(`Ya existe este contrato/licitación en el cliente: ${duplicate.name}`);const row={client_id,name,code,start_date,end_date,net_budget,rules:region?{region}:{},active:true};const {data,error}=await supabase.from("contracts").insert(row).select("id,client_id,name,code,start_date,end_date,net_budget,rules,active").single();if(error)throw error;await log(supabase,user,profile,"Crear contrato / licitación","contracts",data.id,{client:{id:client.id,legal_name:client.legal_name,rut:client.rut},contract:data});revalidatePath("/");}

export async function updateContractBudget(formData:FormData){const {supabase,user,profile}=await ctx();const contract_id=String(formData.get("contract_id")||"").trim();const raw=String(formData.get("net_budget")??"").trim();if(!contract_id)throw new Error("Contrato no válido");if(raw==="")throw new Error("Ingresa el flujo económico mensual autorizado");const net_budget=Number(raw);if(!Number.isFinite(net_budget)||net_budget<0)throw new Error("El monto autorizado debe ser un número igual o mayor a 0");const {data:old,error:oldError}=await supabase.from("contracts").select("id,name,net_budget").eq("id",contract_id).single();if(oldError||!old)throw new Error("Contrato no encontrado");const {data,error}=await supabase.from("contracts").update({net_budget,updated_at:new Date().toISOString()}).eq("id",contract_id).select("id,name,net_budget").single();if(error)throw error;await log(supabase,user,profile,"Actualizar flujo económico mensual del contrato","contracts",contract_id,{old_net_budget:Number(old.net_budget||0),new_net_budget:Number(data.net_budget||0),contract_name:data.name});revalidatePath("/");}

export async function createContractInstallation(formData:FormData){const {supabase,user,profile}=await ctx();const contract_id=String(formData.get("contract_id")||""),name=String(formData.get("name")||"").trim();if(!contract_id||!name)throw new Error("Contrato e instalación son obligatorios");const parent=await supabase.from("contracts").select("id").eq("id",contract_id).eq("active",true).single();if(parent.error||!parent.data)throw Error("Contrato no válido o inactivo");const address=String(formData.get("address")||"").trim()||null;const {data:existing,error:ee}=await supabase.from("installations").select("id,name,address").eq("contract_id",contract_id);if(ee)throw ee;const duplicate=(existing||[]).find((x:any)=>norm(x.name)===norm(name)||(address&&norm(x.address)===norm(address)));if(duplicate)throw new Error(`La instalación ya existe: ${duplicate.name}`);const row={contract_id,name,region:String(formData.get("region")||"").trim()||null,city:String(formData.get("city")||"").trim()||null,commune:String(formData.get("commune")||"").trim()||null,address,collaborator_count:nonnegativeConfiguration(String(formData.get("collaborator_count")||"0"),"Cantidad de colaboradores"),active:true};const {data,error}=await supabase.from("installations").insert(row).select("id,name,contract_id,region,city,commune,address,collaborator_count").single();if(error)throw error;await log(supabase,user,profile,"Crear instalación","installations",data.id,data);revalidatePath("/");}

export async function updateClientIdentity(formData:FormData){
 const {supabase,user,profile}=await ctx();const id=String(formData.get("id")||"").trim(),legal_name=String(formData.get("legal_name")||"").trim(),rut=String(formData.get("rut")||"").trim()||null;
 if(!id||!legal_name)throw new Error("Cliente y razón social son obligatorios");
 const {data:old,error:oe}=await supabase.from("clients").select("id,legal_name,rut,business_center,active").eq("id",id).single();if(oe||!old)throw new Error("Cliente no encontrado");
 const {data:others,error:de}=await supabase.from("clients").select("id,legal_name,rut").neq("id",id);if(de)throw de;
 if((others||[]).some(x=>rut?normRut(x.rut)===normRut(rut):!x.rut&&norm(x.legal_name)===norm(legal_name)))throw new Error("Ya existe otro cliente con esa identificación");
 const {data,error}=await supabase.from("clients").update({legal_name,rut,...await businessCenterFields(supabase,formData)}).eq("id",id).select("id,legal_name,rut,business_center,active").single();if(error||!data)throw error||new Error("No se pudo editar");
 await log(supabase,user,profile,"Corregir datos del cliente","clients",id,{before:old,after:data});revalidatePath("/");return{ok:true};
}
export async function setClientActive(id:string,active:boolean){
 const {supabase,user,profile}=await ctx();const {data:old,error:oe}=await supabase.from("clients").select("id,legal_name,active").eq("id",id).single();if(oe||!old)throw new Error("Cliente no encontrado");
 const {data,error}=await supabase.from("clients").update({active}).eq("id",id).select("id,active").single();if(error||!data)throw error||new Error("No se pudo cambiar el estado");
 await log(supabase,user,profile,active?"Reactivar cliente":"Desactivar cliente","clients",id,{before:old,after:data});revalidatePath("/");return{ok:true};
}

export async function saveContractDetails(formData:FormData){
 const {supabase,user,profile}=await ctx();
 const contractId=String(formData.get("contract_id")??"").trim(),name=String(formData.get("name")??"").trim(),raw=String(formData.get("net_budget")??"").trim();
 if(!contractId||!name)throw new Error("Contrato y nombre son obligatorios");
 const netBudget=raw===""?undefined:Number(raw);
 if(netBudget!==undefined&&(!Number.isFinite(netBudget)||netBudget<0))throw new Error("El presupuesto mensual debe ser un número igual o mayor a 0");
 const {data:old,error:loadError}=await supabase.from("contracts").select("id,name,net_budget").eq("id",contractId).single();
 if(loadError||!old)throw new Error("Contrato no encontrado");
 if(netBudget===undefined&&old.net_budget!=null)throw new Error("Ingresa el presupuesto mensual autorizado; usa 0 si corresponde.");
 const {data,error}=await supabase.from("contracts").update({name,...(netBudget===undefined?{}:{net_budget:netBudget}),updated_at:new Date().toISOString()}).eq("id",contractId).select("id,name,net_budget").single();
 if(error||!data)throw new Error("No fue posible guardar el contrato.");
 await log(supabase,user,profile,"Actualizar contrato y presupuesto mensual","contracts",contractId,{anterior:old,nuevo:data});
 revalidatePath("/");
}
