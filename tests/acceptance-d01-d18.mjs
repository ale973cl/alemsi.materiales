import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const matrix = [
 ['D01','Alta de cliente, contrato, dos sedes y bloqueo de duplicado',['master'],'multiRole,ui,db,recovery'],
 ['D02','Campaña directa y levantamiento; enlace y exclusividad por sede',['campaign'],'multiRole,ui,db,recovery'],
 ['D03','Máximos mensuales/bimestrales/trimestrales/cuatrimestrales y presupuesto',['campaign','limits'],'ui,db,recovery'],
 ['D04','OC por déficit; stock, cabecera/líneas y doble toque',['purchase'],'ui,db,recovery'],
 ['D05','Estados reales, búsqueda y contador de OC',['purchase'],'ui,db,recovery'],
 ['D06','Factura 909007 con OC manual; exactamente 3 paquetes',['receipt'],'ui,db,recovery'],
 ['D07','Captura cámara, permisos, JPG grande/pequeño, HEIC y corrección OCR',['receipt','layout'],'androidChrome,iphoneSafari,ui,db,recovery'],
 ['D08','Sin OC; motivo, proveedor, tipos, RUT y error sin cambios',['receipt'],'ui,db,recovery'],
 ['D09','Identidad, repetición, rechazo sin inventario y dos centros a una bodega',['receipt'],'ui,db,recovery'],
 ['D10','Dos facturas parciales; saldos después de cada una, reintento idempotente',['receipt'],'ui,db,recovery'],
 ['D11','Adjunto y Kardex; falla y reintento con costo y saldo',['receipt','inventory'],'ui,db,recovery'],
 ['D12','Preparación y consolidado por comunas; cantidades/estados exclusivos',['dispatch'],'ui,db,recovery'],
 ['D13','Permiso por ruta, salida y continuidad escritorio/móvil',['dispatch','layout'],'multiRole,desktop,mobile,ui,db,recovery'],
 ['D14','Firma válida persiste y los intentos inválidos no alteran la guía',['dispatch'],'ui,db,recovery'],
 ['D15','Detalle, historial, impresión, PDF, ZIP y correo; cero fiel, no doble stock',['dispatch','delivery'],'ui,db,pdf,zip,testInbox,recovery'],
 ['D16','Sobrante con motivo y respeto del máximo; devuelve una vez y concilia',['dispatch','delivery'],'ui,db,recovery'],
 ['D17','Buzón de prueba; PDF firmado, demora/error e idempotencia',['outbox'],'ui,db,pdf,testInbox,recovery'],
 ['D18','Finanzas, precio histórico y cierre con pendientes',['limits','delivery','finance'],'ui,db,recovery'],
];
const suites={
 master:['qa-unified-import.mjs','qa-inventory-master.mjs'],
 campaign:['qa-monthly-campaign.mjs','qa-campaign-coverage.mjs','qa-installation-campaign-period.mjs'],
 limits:['qa-material-budget.mjs','qa-monthly-budget-coverage.mjs','qa-period-delivery-policy.mjs','qa-operational-integrity.mjs'],
 purchase:['qa-material-circuits.mjs','qa-operational-regression.mjs'],
 receipt:['qa-receipt-integrity.mjs'],
 inventory:['qa-inventory-count.mjs'],
 dispatch:['qa-dispatch-copy.mjs','qa-dispatch-mobile.mjs','qa-dispatch-search.mjs'],
 delivery:['qa-installation-delivery.mjs','qa-dispatch-signed-evidence.mjs'],
 outbox:['qa-signed-delivery-worker.mjs','qa-delivery-outbox-postgres.mjs'],
 finance:['qa-dispatch-finance-snapshots.mjs','qa-dispatch-finance-snapshots-db.mjs'],
 layout:['qa-mobile-operational.mjs','qa-ux-contract.mjs'],
};
function collect(lines,name){return Number(lines.match(new RegExp('^# '+name+' (\\d+)$','m'))?.[1]??0)}
export function classify(evidence, required){
 if(!evidence) return 'PENDIENTE_PREVIEW';
 if(!['approved','failed'].includes(evidence.result)) return 'EVIDENCIA_INCOMPLETA';
 if(!/^[a-f0-9]{7,40}$/i.test(evidence.version??'')||typeof evidence.role!=='string'||!evidence.role.trim()||!evidence.qaOrigin||typeof evidence.observed!=='string'||!evidence.observed.trim())return 'EVIDENCIA_INCOMPLETA';
 if(evidence.result==='failed')return 'FALLIDO_PREVIEW';
 for(const key of required.split(',')){
  const item=evidence.proofs?.[key];
  if(typeof item!=='string'||!item.trim())return 'EVIDENCIA_INCOMPLETA';
  if(['androidChrome','iphoneSafari'].includes(key)&&evidence.physicalDevices?.[key]!==true)return 'EVIDENCIA_INCOMPLETA';
 }
 return 'APROBADO_PREVIEW_SEGUN_EVIDENCIA';
}
function main(){
 const results={};
 for(const file of new Set(Object.values(suites).flat())){
  const run=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--test','--test-reporter=tap','tests/'+file],{encoding:'utf8',timeout:180000});
  const log=run.stdout??'';
  results[file]={exit:run.status,passed:collect(log,'pass'),failed:collect(log,'fail'),skipped:collect(log,'skipped'),...(run.status!==0?{error:(run.stderr||log).slice(-1600)}:{})};
 }
 const evidence=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):{};
 const cases=matrix.map(([id,scenario,groups,required])=>{
  const files=[...new Set(groups.flatMap(k=>suites[k]))];
  const local=files.length===0?'SIN_SONDA_LOCAL':files.some(f=>results[f].exit!==0||!results[f].passed)?'FALLA_LOCAL':'COBERTURA_LOCAL_PARCIAL';
  return {id,scenario,local,suites:files,preview:classify(evidence[id],required),required:required.split(',')};
 });
 const totals=Object.values(results).reduce((a,b)=>({passed:a.passed+b.passed,failed:a.failed+b.failed,skipped:a.skipped+b.skipped}),{passed:0,failed:0,skipped:0});
 console.log(JSON.stringify({scope:'Son tareas locales (código/modelo/SQL de fixture); no equivalen a ejecución E2E.',totals,results,cases},null,2));
 if(Object.values(results).some(x=>x.exit!==0||!x.passed))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main();
