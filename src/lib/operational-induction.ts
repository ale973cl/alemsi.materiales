export type GuideStep={title:string;instruction:string};
export type GuidePreference={disabled:boolean;seen:string[]};
type Store={getItem(key:string):string|null;setItem(key:string,value:string):void};
const memory=new Map<string,GuidePreference>();
export const guideKey=(account:string)=>"alemsi:induction:v1:"+encodeURIComponent(account);
const initial=():GuidePreference=>({disabled:false,seen:[]});
export function parseGuidePreference(raw:string|null):GuidePreference{
 if(!raw)return initial();
 try{const x=JSON.parse(raw);if(!x||typeof x!=="object")return initial();return {disabled:x.disabled===true,seen:Array.isArray(x.seen)?[...new Set<string>(x.seen.filter((s:unknown):s is string=>typeof s==="string"))].slice(0,50):[]};}catch{return initial();}
}
export function readGuidePreference(account:string,store?:Store):GuidePreference{
 const key=guideKey(account);
 try{const raw=store?.getItem(key);if(raw!==null&&raw!==undefined)return parseGuidePreference(raw);}catch{}
 return memory.get(key)||initial();
}
export function recordGuidePreference(account:string,view:string,disable:boolean,store?:Store){
 const key=guideKey(account),prior=readGuidePreference(account,store),next={disabled:prior.disabled||disable,seen:[...new Set([...prior.seen,view])]};
 memory.set(key,next);try{store?.setItem(key,JSON.stringify(next));}catch{}return next;
}
export function shouldShowGuide(p:GuidePreference,view:string){return !p.disabled&&!p.seen.includes(view);}
const step=(title:string,instruction:string):GuideStep=>({title,instruction});
const guides:Record<string,GuideStep[]>={
 inicio:[step("Indicadores","Pulsa un indicador para abrir su módulo. Actualizar consulta las cifras recientes."),step("Circuito de materiales","Configura clientes y materiales; prepara campañas, compra faltantes, recibe, prepara y entrega."),step("Navegación","Usa Menú o los accesos inferiores. Puedes reabrir esta ayuda con Guía o desactivar las inducciones automáticas.")],
 clientes:[step("Clientes y contratos","En Maestros, abre Clientes. Busca por cliente, RUT, contrato o instalación. Usa Nuevo cliente o Importar."),step("Instalaciones","Abre un cliente para revisar sus contratos y sedes. El color indica el estado de la campaña; cada tarjeta muestra su avance."),step("Configuración","En el contrato, configura materiales y máximos mensuales por instalación. Revisa el presupuesto antes de planificar."),step("Otros maestros","Materiales contiene fichas, proveedores y precios. Proveedores contiene datos de compra. Usuarios y permisos dependen de tu perfil.")],
 maestro:[step("Maestro único","Busca un material antes de agregarlo. Comprueba familia, nombre, unidad y presentación comercial."),step("Compra y valores","Configura proveedor primario y precio neto por unidad comercial. Valida el CSV antes de importar.")],
 matriz:[step("Elegir contrato","Busca un cliente o contrato y abre la configuración."),step("Cantidades máximas","Selecciona una instalación y agrega materiales desde el maestro. Puedes elegir varios sin cerrar la búsqueda. Vacío significa no asignado; cero significa sin cantidad autorizada."),step("Guardar cambios","Los máximos son mensuales. Revisa la valorización y guarda antes de cambiar la planificación; las campañas existentes no se modifican automáticamente."),step("Guías históricas","La simulación OCR revisa períodos y cantidades. No equivale a una entrega real.")],
 campañas:[step("Modalidad","Elige con o sin levantamiento. Con levantamiento se descuenta el remanente; sin levantamiento se usan máximos autorizados."),step("Cobertura","Indica nombre, período y selecciona instalaciones. Una instalación en otra campaña activa queda bloqueada."),step("Consolidar","Confirma la campaña y continúa a Levantamientos o Consolidado, según modalidad.")],
 levantamientos:[step("Seleccionar instalación","Abre una campaña y busca la instalación."),step("Contar remanente","Registra las existencias físicas, no la cantidad que quieres pedir. Verifica la presentación."),step("Confirmar","Confirma el conteo. Puedes enviar acceso remoto a quien realiza el levantamiento.")],
 consolidado:[step("Elegir campaña","Busca campaña o cliente para consultar necesidades."),step("Faltantes","Revisa necesidad, stock libre y OC pendientes. Selecciona los productos que faltan."),step("Comprar","Revisa cantidades y proveedor primario, que puedes cambiar. Se agrupan líneas por proveedor.")],
 compras:[step("Documentos","Busca OC o cotización. Revisa proveedor, cantidades, importes y estado."),step("Recepción","Recibe las OC emitidas con cantidades pendientes. No vuelvas a comprar líneas cubiertas.")],
 compraDirecta:[step("Compra directa","Selecciona proveedor y materiales del maestro; verifica cantidades, presentación y valores netos antes de emitir.")],
 recepcion:[step("Origen","Selecciona una OC pendiente o Recepción sin OC."),step("Método","Registra manualmente o usa OCR cuando esté habilitado. Verifica folio, proveedor, unidades y cantidades."),step("Confirmar","Coteja diferencias y productos. Confirmar el cotejo carga inventario; el historial permite consultar documentos.")],
 inventario:[step("Existencias","Busca producto, código o familia. Consulta saldo Kardex, reservas y disponibilidad."),step("Conteo físico","Si tienes permiso, cuenta unidades comerciales completas y registra la justificación del ajuste.")],
 preparacion:[step("Consolidado","Busca campaña, cliente, instalación o material. Selecciona una métrica para consultar cantidades."),step("Tanda","En Entregas, selecciona instalaciones con stock y abre la preparación. Verifica cantidades físicamente."),step("Reparto","Confirma preparación de la ruta antes de habilitar guías de reparto.")],
 entregas:[step("Preparación","Selecciona instalaciones con stock. Confirma las cantidades preparadas por instalación. Las diferencias quedan pendientes."),step("Ruta","Asigna responsables, ordena entregas y valida la preparación física antes de iniciar la salida."),step("Entrega y diferencias","Registra cantidades entregadas, receptor y firma. Las diferencias se regularizan; no se acreditan automáticamente a bodega.")],
 terreno:[step("Ruta","Selecciona una ruta asignada o toma una disponible. Solo las rutas iniciadas permiten entregar."),step("Instalación","Elige cualquier parada pendiente o varias para procesar en cadena. Cada guía se confirma por separado."),step("Firma y cierre","Revisa cantidades reales, receptor y firma. Registra la entrega y comprueba que aparezca en Procesadas.")],
 finanzas:[step("Expediente","Busca cliente o campaña y consulta el detalle de consumo."),step("Importes","Distingue presupuesto autorizado, consumo y valorización referencial. No confundas compras con entregas.")],
 presupuesto:[step("Compras facturadas","Consulta facturas contabilizadas por contrato. Los importes de compra no equivalen a entregas valorizadas.")],
 vencimientos:[step("Proveedores","Consulta facturas y vencimientos disponibles. Verifica el documento antes de registrar un pago.")],
};
export function guideSteps(view:string):GuideStep[]{return guides[view]||[];}
