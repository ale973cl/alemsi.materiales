export type GuideStep={title:string;instruction:string;target:string;interactive?:boolean;nextView?:string;action?:"open-campaign";showValue?:boolean};
export type GuidePreference={disabled:boolean;seen:string[]};
type Store={getItem(key:string):string|null;setItem(key:string,value:string):void};
const memory=new Map<string,GuidePreference>();
export const guideKey=(account:string)=>"alemsi:induction:v1:"+encodeURIComponent(account);
const initial=():GuidePreference=>({disabled:false,seen:[]});
export function parseGuidePreference(raw:string|null):GuidePreference{
 if(!raw)return initial();
 try{const x=JSON.parse(raw);if(!x||typeof x!=="object")return initial();return {disabled:x.disabled===true,seen:Array.isArray(x.seen)?[...new Set<string>(x.seen.filter((s:unknown):s is string=>typeof s==="string"))].slice(-100):[]};}catch{return initial();}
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

const step=(target:string,title:string,instruction:string,interactive=false):GuideStep=>({target,title,instruction,interactive});
const home=(key:string,title:string,instruction:string):GuideStep=>({...step("[data-tour-home="+key+"]",title,instruction),showValue:true});
const search=(title:string,instruction:string)=>step(".dispatchContextSearch input[role=combobox]",title,instruction);
const guides:Record<string,GuideStep[]>={
 inicio:[
 step(".mobileMenuToggle, [data-tour-nav=inicio]","Tu centro de operaciones","Desde este menú recorres la planificación, abastecimiento, bodega, entregas, finanzas y administración. En Inicio se resume el estado del trabajo que requiere atención."),
 step(".operationsDashboardIntro h2","Indicadores de operación","Estas cifras se consultan desde los registros del sistema. Cada indicador permite abrir la etapa correspondiente y detectar qué trabajo queda pendiente."),
 home("openCampaigns","Campañas abiertas","Una campaña organiza el abastecimiento de instalaciones para un período definido. Este indicador cuenta campañas que siguen abiertas; no significa que todos sus materiales estén preparados o entregados."),
 home("pendingSurveys","Levantamientos pendientes","Son instalaciones con estado pendiente de toma. Se cuenta el remanente físico de cada material para calcular cuánto falta entregar respecto del máximo autorizado. Las campañas directas no requieren ese conteo."),
 home("openPOs","Órdenes emitidas","Órdenes de compra que tienen estado Emitida. Aquí identificas compras emitidas al proveedor; una OC no significa que la mercadería ya esté en bodega."),
 home("partialReceipts","Recepciones parciales","Recepciones registradas como Parcial. Indican una diferencia entre lo comprado y lo recibido. Verifica los saldos antes de comprometer materiales."),
 home("openDispatches","Guías en proceso","Guías en borrador, pendientes, en preparación, listas para despacho o en tránsito. Aún no equivalen a una entrega confirmada."),
 home("delivered","Guías conformes","Entregas registradas con estado Entregado conforme. Representan guías cuya recepción se confirmó sin observaciones."),
 home("incident","Entregas con incidencias","Incluye entregas parciales, con observaciones, parciales regularizadas y rechazadas. Una guía con incidencia no necesariamente mantiene un saldo pendiente: consulta su detalle."),
 home("totalGuides","Guías registradas","Total de guías no anuladas consideradas en el seguimiento visible. El panel puede limitarse a los movimientos más recientes."),
 home("emailPending","Correos pendientes","Mensajes que siguen en cola. No representan entregas físicas ni compras pendientes."),
 step("#operations-workload-chart h3","Carga de trabajo","Compara la cantidad de registros por etapa. Sirve para reconocer dónde se concentra el trabajo; las barras no son porcentajes de avance de la campaña."),
 step("#operations-delivery-title","Seguimiento de entregas","Aquí puedes apreciar las guías conformes, en proceso y con incidencias agrupadas por cliente, campaña o mes de movimiento."),
 step("#operations-group","Agrupar el seguimiento","Cambia la agrupación para revisar un cliente, una campaña o el período registrado. La agrupación no modifica los movimientos."),
 step(".operationsGroupRows .operationsGroupRow","Interpretar el avance","Cada fila muestra el total de guías y su distribución por estado. Abre Entregas para revisar las cantidades reales y los datos de recepción."),
 step("#operations-budgets-title","Presupuesto neto por contrato","Importes configurados sin IVA. Son montos autorizados registrados, no gastos ni entregas. El panel no confirma que todos correspondan al mismo período."),
 {...step(".operationsBudgetSummary","Presupuesto configurado","Este total reúne los montos registrados de los contratos consultados. Revisa cuántos tienen presupuesto y cuántos faltan configurar; no lo interpretes como saldo disponible."),showValue:true},
 step(".operationsBudgetRows .operationsBudgetRow","Presupuesto por cliente y contrato","Consulta el monto de cada contrato. Sin configurar significa que todavía falta registrar un presupuesto; no es una autorización de gasto ilimitada."),
 home("clients","Clientes activos","Clientes habilitados en el maestro. Desde Administración puedes gestionar sus contratos e instalaciones."),
 home("installations","Instalaciones activas","Sedes habilitadas que pueden participar en el abastecimiento. Cada instalación debe tener sus materiales y cantidades máximas correctamente configurados."),
 home("materials","Materiales activos","Productos habilitados del maestro único. Sus unidades comerciales, presentaciones, proveedores y precios permiten planificar compras y entregas."),
 {...step('[data-tour-nav="campañas"], [data-tour-action="campañas"]',"Planificación","Ahora pasaremos a Planificación. Allí se organizan los períodos de abastecimiento y se crean las campañas con o sin levantamiento."),nextView:"campañas"}
 ],
 clientes:[step("[data-tour-master=clients]","Clientes","Abre el maestro de clientes, contratos e instalaciones.",true),step("[data-tour-master=suppliers]","Proveedores","Consulta las fichas comerciales de proveedores.",true),step("[data-tour-master=materials]","Materiales","Consulta los productos, unidades y precios.",true)],
 "clientes:listado":[search("Buscar cliente","Busca por nombre, RUT, contrato o instalación."),step(".clientIndexActions button:first-child","Nuevo cliente","Abre el formulario de registro.",true),step(".clientIndexActions button:nth-child(2)","Importar","Abre la carga de clientes, contratos e instalaciones.",true),step(".clientCardGrid button","Ficha del cliente","Abre sus contratos e instalaciones.",true)],
 "clientes:ficha":[step(".focusActions button:first-of-type","Editar datos","Modifica la identidad del cliente.",true),step(".contractGroups .contractGroup summary, .contractIndexList .contractIndexRow:not(.head), .contractGroups summary","Contrato","Abre el contrato y consulta sus instalaciones.",true)],
 "clientes:materiales":[search("Buscar material","Busca por producto, código o familia."),step(".catalogCompactActions button:first-child","Nuevo producto","Crea una ficha solo si no existe en el maestro.",true),step(".catalogCompactActions button:nth-child(2)","Importar CSV","Actualiza el maestro desde un archivo.",true),step(".catalogRowActions button","Configurar","Consulta la presentación comercial, proveedores y precio.",true)],
 maestro:[search("Buscar material","Busca por producto, código o familia."),step(".catalogCompactActions button:first-child","Nuevo producto","Crea una ficha solo si no existe en el maestro.",true),step(".catalogCompactActions button:nth-child(2)","Importar CSV","Actualiza el maestro desde un archivo.",true),step(".catalogRowActions button","Configurar","Consulta la presentación comercial, proveedores y precio.",true)],
 matriz:[search("Buscar contrato","Filtra por cliente, contrato o instalación."),step(".contractIndexList .contractIndexRow:not(.head) button, .contractIndexList .contractIndexRow:not(.head)","Abrir contrato","Abre la configuración de sus materiales.",true)],
 "matriz:configuracion":[step(".matrixCurrentSite button","Instalación","Selecciona la sede que vas a configurar.",true),search("Buscar material","Busca por nombre, código o familia."),step(".profileToolbarActions button","Acciones del perfil","Agrega materiales del maestro o consulta los cambios."),step(".matrixCompactRow input, .materialProfileList input[type=number]","Máximo mensual","Registra el máximo autorizado. Vacío: no asignado. Cero: sin cantidad autorizada."),step(".matrixEconomics","Valorización","Compara el valor de la configuración con el presupuesto."),step(".dedicatedActions button[type=submit], .materialProfilePage .dedicatedActions button:last-child","Guardar","Guarda únicamente cuando hayas verificado las cantidades.")],
 campañas:[
 step(".campaignListHead h2","Planificación de campañas","Esta sección organiza el abastecimiento para uno o varios clientes e instalaciones. Las campañas determinan qué período y qué necesidades se van a gestionar."),
 step("[data-tour-campaign-state=open]","Campaña abierta","Una campaña abierta está en ejecución. Revisa su cobertura, el avance de las instalaciones y los requerimientos; todavía puede tener etapas pendientes."),
 step("[data-tour-campaign-state=closed]","Campaña cerrada","Una campaña cerrada ya no se gestiona como abierta. Puedes consultar su histórico, sin asumir que todas las entregas fueron completas."),
 search("Encontrar una campaña","Busca por nombre, cliente, región o instalación. Selecciona las etiquetas para combinar criterios; quítalas para ampliar los resultados."),
 step(".campaignOpenLink","Consultar campaña","Aquí puedes abrir una campaña existente y revisar el estado de cada instalación, sus levantamientos o requerimientos."),
 {...step("[data-tour=campaign-new]","Crear una nueva campaña","Para iniciar un período de abastecimiento, abre Nueva campaña. El primer paso es decidir si necesitas contar las existencias físicas de las instalaciones."),interactive:true,action:"open-campaign"}
 ],
 "campañas:modalidad":[step("[data-tour=campaign-survey]","Con levantamiento","Úsala cuando necesitas conocer las existencias que quedaron en cada instalación. El sistema compara el remanente contado con el máximo autorizado del período y genera únicamente la necesidad faltante. Puedes pulsar este botón para continuar.",true),step("[data-tour=campaign-direct]","Sin levantamiento","Úsala cuando corresponde abastecer según las cantidades programadas, sin conteo previo. El sistema toma los máximos autorizados del período. Ambos métodos llegan al mismo consolidado de necesidades. Pulsa para continuar.",true)],
 "campañas:formulario":[step("[data-tour=campaign-name]","Nombre","Asigna un nombre que permita reconocer el período o grupo de clientes, por ejemplo Abastecimiento enero–abril. El nombre no reemplaza la cobertura configurada."),step("[data-tour=campaign-months]","Cobertura","Indica cuántos meses cubrirá la campaña. Por ejemplo, cuatro meses utilizan cuatro veces el máximo mensual autorizado. Las cantidades físicas deben respetar las unidades comerciales."),step(".campaignModeField button","Cambiar modalidad","Vuelve a elegir con o sin levantamiento.",true),step("input[name=lead_days]","Anticipación","Define cuántos días antes del próximo ciclo se anticipará la planificación. No cambia los máximos ni el presupuesto."),search("Buscar instalaciones","Filtra por cliente, instalación, ciudad, región o contrato."),step(".campaignClientPicker input[type=checkbox]","Instalaciones","Selecciona las instalaciones que recibirán materiales en este ciclo. Una sede en otra campaña activa no puede agregarse de nuevo. Cada sede debe tener materiales mensuales autorizados."),step(".campaignFilterActions button.primary","Seleccionar disponibles","Selecciona las instalaciones disponibles del filtro."),step(".campaignUniverseHead","Resumen","Verifica las instalaciones seleccionadas."),step(".campaignCreatePage button[type=submit]","Crear campaña","Al crear una campaña con levantamiento quedan pendientes las tomas; en una directa se generan los requerimientos según la configuración. Revisa nombre, meses y sedes antes de confirmar. La capacitación no crea registros.")],
 "campañas:detalle":[step(".campaignMetricBar button","Avance","Filtra instalaciones por su estado."),step(".campaignInstallationLineActions button","Instalación","Abre su levantamiento o requerimiento.",true),step(".campaignDetailAdminToggle button","Administrar","Consulta las acciones disponibles para esta campaña.")],
 levantamientos:[search("Buscar","Busca campaña, cliente o instalación."),step(".surveyCampaignQuickList button, .surveyInstallationCompactRow button","Abrir","Elige la campaña y la instalación.",true)],
 "levantamientos:conteo":[step(".surveyMaterialList input[type=number], .surveyEditor input[type=number]","Remanente físico","Registra las existencias reales de la instalación."),step(".surveyEditorActions button","Confirmar","Verifica las cantidades antes de confirmar."),step(".surveyRemoteAccess button","Acceso remoto","Permite realizar el levantamiento desde otro dispositivo.")],
 consolidado:[step(".compactTabs button:first-child","Necesidades","Consulta el abastecimiento por campaña.",true),search("Buscar","Busca campaña, cliente o material."),step(".supplyCampaignRow","Abrir campaña","Consulta sus necesidades y faltantes.",true)],
 "consolidado:detalle":[step(".supplyMetrics","Balance","Consulta necesidad, stock disponible y compras pendientes."),search("Buscar material","Filtra los materiales pendientes."),step(".supplyRowActions button","Editar compra","Ajusta cantidad y proveedor.",true),step(".supplyDocumentControls button:last-child","Generar documentos","Se agrupan los productos seleccionados por proveedor. No se emiten durante la guía.")],
 compras:[step(".compactTabs button:first-child","Documentos","Consulta las necesidades o los documentos de compra.",true),step(".purchaseDocumentList a, .purchaseDocumentList button","Orden o cotización","Abre el documento y revisa su estado.",true)],
 compraDirecta:[step(".compactTabs button:nth-child(2)","Compra directa","Abre el registro de compra independiente.",true),step(".lineEditorHead button","Agregar línea","Agrega un material a la compra.",true)],
 recepcion:[step("[data-tour=receipt-orders]","OC pendientes","Recibe una orden de compra emitida."),step("[data-tour=receipt-without-order]","Sin OC","Abre la recepción de una compra excepcional.",true),step("[data-tour=receipt-history]","Facturas recepcionadas","Consulta los documentos ingresados.",true),search("Buscar OC","Busca por folio, proveedor o estado."),step(".receiptMatches button","Abrir orden","Abre la recepción de esta OC.",true)],
 "recepcion:documento":[step(".receiptDocument input:not([type=hidden]), .receiptDocument select","Documento","Registra o verifica los datos de la factura."),step(".receiptTable input[type=number]","Cantidad recibida","Comprueba las unidades físicas y diferencias."),step(".receiptDedicatedActions button:last-child","Confirmar recepción","Solo confirma cuando el documento y las cantidades estén conciliados.")],
 inventario:[search("Buscar stock","Busca por producto, familia o código."),step(".inventorySummary","Existencias","Consulta saldo Kardex, reservas y disponibilidad."),step(".inventoryStockCompact","Detalle del material","Abre los movimientos y el conteo físico.",true),step(".inventoryMasterAccess","Maestro","Abre las fichas de materiales.",true)],
 "inventario:detalle":[step(".inventorySummary","Saldo y reservas","Consulta el saldo del producto."),step(".inventoryDetailActions button","Conteo físico","Abre el registro de ajuste, si tu perfil lo permite.",true),step(".inventoryCountActions button:last-child","Guardar ajuste","Verifica el conteo y su justificación antes de guardar.")],
 preparacion:[search("Buscar preparación","Busca cliente, campaña, instalación o material."),step(".prepMetricGrid button","Cantidad","Cambia entre necesidad, cobertura, entregado y pendientes."),step(".prepMaterialCard summary, .prepDesktopMatrix tbody tr td","Detalle","Consulta las cantidades por instalación.",true)],
 entregas:[step(".dispatchBuckets button:first-child","Preparación","Consulta las instalaciones con materiales por preparar.",true),step(".dispatchBuckets button:nth-child(2)","Asignar ruta","Consulta las reservas listas para asignación.",true),step(".dispatchBuckets button:nth-child(3)","Rutas asignadas","Consulta las rutas y su preparación.",true),search("Buscar","Filtra por campaña, cliente o instalación.")],
 "entregas:tanda":[step(".batchPrepTabs button:nth-child(2)","Consolidado de campaña","Revisa e imprime el consolidado de todos los materiales de esta campaña.",true),step(".batchPrepTabs button:first-child","Instalaciones","Revisa diferencias; cada instalación incompleta queda pendiente entera.",true),step(".batchPrepFooter button","Confirmar preparación","Confirma la preparación física de toda la campaña antes de emitir las guías."),step(".batchPrepFooter","Generación de guías","Después de confirmar, acepta generar todas las guías de las instalaciones completas.")],
 terreno:[step(".fieldSelect select, .fieldProgress, .fieldFree button","Ruta","Selecciona una ruta asignada o toma una disponible. Debe estar iniciada para entregar."),step(".fieldTabs button:first-child","Pendientes","Consulta las instalaciones por entregar.",true),step(".fieldTabs button:nth-child(2)","Procesadas","Consulta las entregas registradas.",true),step(".fieldStop>button","Seleccionar instalación","Abre la guía para registrar su entrega.",true),step(".fieldBatchActions button","Acciones múltiples","Procesa varias guías en cadena, confirmándolas por separado.",true)],
 "terreno:entrega":[step(".deliveryLines","Materiales","Comprueba cantidades efectivamente recibidas."),step(".deliveryFields input","Receptor","Registra los datos de quien recibe."),step(".signatureLaunch","Firma","Abre el recuadro de firma.",true),step(".deliveryStickyAction .deliveryConfirm","Confirmar","Registra la entrega solo cuando los datos y la firma sean correctos.")],
 "entregas:entrega":[step(".deliveryLines","Materiales","Comprueba cantidades efectivamente recibidas."),step(".deliveryFields input","Receptor","Registra los datos de quien recibe."),step(".signatureLaunch","Firma","Abre el recuadro de firma.",true),step(".deliveryStickyAction .deliveryConfirm","Confirmar","Registra la entrega solo cuando los datos y la firma sean correctos.")],
 finanzas:[search("Buscar expediente","Busca cliente o campaña."),step(".financeClientRow","Cliente","Abre su expediente.",true),step(".financeMetrics","Importes","Distingue presupuesto y consumo referencial.")],
 presupuesto:[step(".materialBudgetFilters input, .materialBudgetFilters select","Filtros","Selecciona los contratos y períodos."),step(".materialBudgetTotals","Compras facturadas","Consulta los importes netos de compra, no de entregas.")],
 vencimientos:[step(".financeTabs button","Facturas y vencimientos","Consulta los documentos y sus plazos de pago.",true)],
};
const stages:Record<string,[string,string][]>={
 campañas:[[".campaignCreatePage input[name=name]","formulario"],["[data-tour=campaign-survey]","modalidad"],[".campaignMetricBar","detalle"]],
 clientes:[[".clientCardGrid, .clientIndexActions","listado"],[".clientFocusedMaster .focusActions","ficha"],[".catalogCompactActions","materiales"]],
 matriz:[[".materialProfilePage .matrixSiteNav, .materialProfilePage .materialProfileList","configuracion"]],
 levantamientos:[[".surveyMaterialList, .surveyEditorStandalone","conteo"]],
 consolidado:[[".supplyDocumentControls, .supplyList[aria-label]","detalle"]],
 recepcion:[[".receiptDedicatedPage .receiptDocument, .receiptDedicatedPage .receiptTable","documento"]],
 inventario:[[".inventoryDetailHead","detalle"]],
 entregas:[[".deliveryModalV3","entrega"],[".batchPreparationWorkspace","tanda"]],
 terreno:[[".deliveryModalV3","entrega"]],
};
export function tourStage(view:string,has:(selector:string)=>boolean){return stages[view]?.find(([selector])=>has(selector))?.[1]||"";}
export function tourVisitKey(view:string,stage:string){return "tour:v2:"+view+(stage?":"+stage:"");}
export function guideSteps(view:string,stage=""):GuideStep[]{return guides[stage?view+":"+stage:view]||[];}
export type TourRect={left:number;top:number;width:number;height:number};
export function spotlightLayout(rect:TourRect,w:number,h:number,panelHeight:number){
 const margin=10,gap=10,width=Math.max(0,Math.min(360,w-2*margin)),height=Math.min(panelHeight,Math.max(0,h-2*margin));
 const left=Math.max(0,Math.min(w,rect.left-4)),top=Math.max(0,Math.min(h,rect.top-4));
 const right=Math.max(left,Math.min(w,rect.left+rect.width+4)),bottom=Math.max(top,Math.min(h,rect.top+rect.height+4));
 const x=Math.max(margin,Math.min(w-margin-width,(left+right-width)/2));
 const below=h-bottom-gap-margin,above=top-gap-margin;
 const side=below>=height?"below":above>=height?"above":below>=above?"below":"above";
 const y=Math.max(margin,Math.min(h-margin-height,side==="below"?bottom+gap:top-gap-height));
 return {hole:{left,top,width:right-left,height:bottom-top},panel:{left:x,top:y,width,maxHeight:Math.max(0,h-2*margin)},side};
}
