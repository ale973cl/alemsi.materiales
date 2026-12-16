// Orden de trabajo en terreno para "En entrega".
// Regla (Alejandro, 16-dic-2026): lo que está en entrega activa aparece siempre primero;
// lo ya registrado sale de la lista ("si ya está entregado, ya no hay nada más que hacer aquí");
// tras guardar, la persona sigue en su ruta y parada. Lo registrado vive en Entregadas / Pendientes material.

export type PriorityStop={id:string;delivery_order:number|string;dispatches?:{status?:string|null}|null};
export type PriorityRoute={id:string;status:string;planned_date?:string|null;created_at?:string|null;delivery_route_dispatches?:PriorityStop[]};

const ACTIVE_ROUTE=new Set(["En tránsito","Parcialmente entregada"]);
const REGISTERED=new Set(["Entregado","Entregado conforme","Entrega con observaciones","Entrega parcial","Entrega parcial regularizada","Rechazado/No entregado","Anulado"]);
/** Parada que aún requiere trabajo en terreno (por preparar, por salir o en camino). */
export const isPendingStop=(s:PriorityStop)=>!REGISTERED.has(String(s.dispatches?.status||""));
/** Parada lista para registrar la entrega ahora. */
export const isDeliverableStop=(s:PriorityStop)=>s.dispatches?.status==="En tránsito";

export function orderedStops(route:PriorityRoute):PriorityStop[]{
 return [...(route.delivery_route_dispatches||[])].sort((a,b)=>Number(a.delivery_order)-Number(b.delivery_order));
}

/** Paradas numeradas por su orden de ruta: solo las que quedan por entregar se muestran; las registradas salen. */
export function stopBuckets(route:PriorityRoute){
 const numbered=orderedStops(route).map((stop,i)=>({stop,number:i+1}));
 return {pending:numbered.filter(x=>isPendingStop(x.stop)),registered:numbered.filter(x=>!isPendingStop(x.stop)).length,total:numbered.length};
}

/** Rutas visibles en "En entrega": solo las que aún tienen paradas por entregar. */
export function workRoutes<T extends PriorityRoute>(routes:T[],focusRouteId?:string|null):T[]{
 return orderRoutes(routes.filter(r=>stopBuckets(r).pending.length>0),focusRouteId);
}

function rank(route:PriorityRoute){
 const pending=stopBuckets(route).pending.length;
 if(!pending)return 3; // sin nada por entregar
 if(ACTIVE_ROUTE.has(route.status))return 0; // en entrega activa
 if(route.status==="Preparada")return 1; // lista para salir
 return 2;
}

/** Rutas en entrega activa primero (la ruta en la que se trabaja encabeza ese grupo), luego por fecha. */
export function orderRoutes<T extends PriorityRoute>(routes:T[],focusRouteId?:string|null):T[]{
 return [...routes].sort((a,b)=>{
  const ra=rank(a),rb=rank(b);
  if(ra!==rb)return ra-rb;
  if(focusRouteId&&a.id!==b.id){if(a.id===focusRouteId)return -1;if(b.id===focusRouteId)return 1;}
  return String(a.planned_date||"").localeCompare(String(b.planned_date||""))||String(a.created_at||"").localeCompare(String(b.created_at||""));
 });
}

/** Ruta que debe quedar abierta: la que se estaba trabajando si aún existe, o la primera en entrega activa. */
export function defaultOpenRoute(routes:PriorityRoute[],focusRouteId?:string|null):string|null{
 const work=workRoutes(routes,focusRouteId);
 if(focusRouteId&&work.some(r=>r.id===focusRouteId))return focusRouteId;
 return work[0]?.id||null;
}
