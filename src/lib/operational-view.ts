export const operationalTitles:Record<string,string>={inicio:"Inicio",directorio:"Directorio de instalaciones",clientes:"Administración",campañas:"Planificación",matriz:"Matriz de materiales",levantamientos:"Levantamientos",consolidado:"Consolidado de necesidades",compraDirecta:"Compra directa",finanzas:"Finanzas",vencimientos:"Vencimientos de proveedores",preparacion:"Preparación",inventario:"Bodega e inventario",presupuesto:"Control presupuestario",maestro:"Maestro de materiales",compras:"Documentos de compra",recepcion:"Recepción de mercadería",entregas:"Despachos y entregas"};
export function operationalView(value:unknown){return typeof value==="string"&&Object.prototype.hasOwnProperty.call(operationalTitles,value)?value:"inicio";}

// A primary module can be re-entered without a new server view.
const operationalRootViews=new Set(["inicio","directorio","campañas","consolidado","inventario","entregas","finanzas","clientes"]);
export function operationalModuleReentry(current:string,next:string,href:string):URL|null{
 if(current!==next||!operationalRootViews.has(next))return null;
 const url=new URL(href);
 for(const key of ["campana","cliente","instalacion","toma","modo"])url.searchParams.delete(key);
 return url;
}
