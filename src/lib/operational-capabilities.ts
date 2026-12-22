/**
 * Enumeración estable de funciones de ALEMSI. Los nombres de cargos no son
 * el permiso. La configuración final de perfiles debe hacer cumplir estos
 * códigos en cada endpoint/RPC y en el alcance de instalaciones.
 */
export const CAPABILITY_CATALOG = {
 clients:{label:"Clientes, contratos e instalaciones",actions:["consultar","crear","administrar"]},
 materials:{label:"Maestro de materiales",actions:["consultar","crear","administrar"]},
 suppliers:{label:"Maestro de proveedores",actions:["consultar","crear","administrar"]},
 directory:{label:"Directorio de instalaciones",actions:["consultar","administrar"]},
 campaigns:{label:"Campañas",actions:["consultar","crear","administrar","cerrar"]},
 surveys:{label:"Levantamientos",actions:["consultar","crear","administrar","confirmar"]},
 supply:{label:"Necesidades y consolidado",actions:["consultar","crear","administrar"]},
 purchasing:{label:"Compras y órdenes de compra",actions:["consultar","crear","administrar","autorizar"]},
 receipts:{label:"Recepción y facturas",actions:["consultar","crear","administrar","confirmar"]},
 warehouse:{label:"Inventario y toma física",actions:["consultar","crear","administrar","confirmar","autorizar"]},
 preparation:{label:"Preparación por campaña",actions:["consultar","crear","confirmar"]},
 deliveries:{label:"Guías y entregas",actions:["consultar","crear","administrar","confirmar"]},
 extraordinary:{label:"Despachos extraordinarios",actions:["consultar","crear","autorizar","confirmar"]},
 costs:{label:"Control económico y costos",actions:["consultar","administrar"]},
 payable:{label:"Facturas, vencimientos y pagos",actions:["consultar","administrar","confirmar"]},
 users:{label:"Usuarios y perfiles",actions:["consultar","crear","administrar"]},
 document_config:{label:"Configuración de documentos",actions:["consultar","administrar"]},
 support:{label:"Diagnóstico y soporte técnico",actions:["consultar","administrar"]},
 service:{label:"Estado del servicio",actions:["consultar","administrar"]},
} as const;
export type ModuleCode=keyof typeof CAPABILITY_CATALOG;
export type PermissionAction="consultar"|"crear"|"administrar"|"autorizar"|"confirmar"|"cerrar";
export type PermissionCode=`${ModuleCode}:${PermissionAction}`;
export const TECHNICAL_MODULES:ReadonlySet<ModuleCode>=new Set(["document_config","support","service"]);
export function validCapability(code:string):code is PermissionCode{
 const [m,a,...rest]=code.split(":");
 return rest.length===0&&Object.prototype.hasOwnProperty.call(CAPABILITY_CATALOG,m)&&(CAPABILITY_CATALOG[m as ModuleCode].actions as readonly string[]).includes(a);
}
export function configurableCapabilities(managerIsAdminTotal:boolean):PermissionCode[]{
 return Object.entries(CAPABILITY_CATALOG).flatMap(([module,v])=>(managerIsAdminTotal||!TECHNICAL_MODULES.has(module as ModuleCode))?v.actions.map(a=>`${module}:${a}` as PermissionCode):[]);
}
