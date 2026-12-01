/** Never write mock OCR configuration to the shared operational database. */
export function guideBatchTestStatus(env:Record<string,string|undefined>=process.env){
 const fail=(reason:string)=>({enabled:false as const,reason});
 if(env.VERCEL_ENV!=="preview"||env.ALEMSI_GUIDE_TEST_MODE!=="1")return fail("Guardado de guías de prueba desactivado.");
 let ref="";try{ref=new URL(env.NEXT_PUBLIC_SUPABASE_URL||"").hostname.split(".")[0]}catch{}
 const isolated=(env.ALEMSI_GUIDE_TEST_SUPABASE_REF||"").trim();
 if(!ref||!isolated||ref!==isolated||ref==="vxqxbjkttymgvyskzheu")return fail("Se requiere una base Supabase aislada y expresamente configurada; no se guardó nada.");
 return{enabled:true as const,reason:"Base de pruebas identificada."};
}
