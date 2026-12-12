# Bitácora — ALEMSI Materiales

## 2026-12-10 · Arauco · QA operativo desde interfaz
- Producción `main@2a561da`; se registró la línea base de inventario y entregas. Fase 1 bloqueada: el importador solo recibe CSV y la guía indica extracción externa; falta el PDF exacto. Sin operaciones de escritura en la app, cambios de código ni envíos. [Informe de prevalidación](qa/reportes/2026-12-10-ciclo-completo.md).

## 2026-12-10 · Arauco · Publicación de Recepción
- Admin Total confirma en un paso; Admin y Bodega registran parciales pendientes, que cotejan Finanzas/Gerencia. Migración diferencial aplicada. Sin envíos de prueba y sin habilitar SII. Prueba real de dos folios con 5 unidades revertidas.

## 2026-12-10 · Arauco · Tramo A
- Aplicado solo el diferencial de recepción: índice y RPC multi-factura, sin reejecutar migraciones históricas. Verificados el nuevo registro, ambos RPC V2 intactos, base sin cambios de inventario tras reversión y compilación. La captura móvil y el reintento de adjuntos permanecen en la rama; su prueba de operador pertenece a B.

## 2026-12-10 · Arauco · work/recepcion-foto-movil
- Integra P0-1 a P0-5: Recepción/adjunto, cámara, firma/guías, despacho/outbox y snapshots financieros. Archivos por circuito, nuevas pruebas y ejecutor D01–D18. Base QA migrada, entorno Preview de esta rama configurado para QA. Pruebas locales: 505, compilación y 100 lotes. Pendiente aceptación autenticada end-to-end y dispositivo físico. Para Claude: conservar motor y rama; no habilitar correo real en Preview ni promover a producción.
## 2026-12-10 · Arauco · work/recepcion-foto-movil
- Agrega la opción de mantener saldo pendiente en una OC parcial y admitir el siguiente folio, sin crear una segunda OC. Archivos: acción y ruta de contexto de Recepción, formulario, migración transaccional y pruebas. QA: segunda factura, reintento sin duplicar, folio/receptor incorrecto, cierre y compatibilidad del flujo anterior. Suite 485/485, compilación correcta. No aplicar migración a producción. Para continuidad: falta verificar desde el navegador autenticado contra la base de QA y probar cámara real.

## 2026-12-09 · Arauco · work/recepcion-foto-movil
- Corrige exceso de tamaño en captura móvil y da salida clara a 413/errores no JSON. Mismo archivo preparado para OCR y respaldo con/sin OC, sin modificar PDFs válidos. Pruebas focalizadas: PDF intacto, presupuesto multipart, JPG, HEIC decodificable, errores; tipado sin errores. Pendiente: recorrido móvil y confirmación en QA. No se modificó producción ni la base.

## 2026-12-09 · Arauco · Recepción sin centros configurados
- Activada la regla inicial: el maestro vacío acepta un receptor válido; al agregar el primer centro se exige coincidencia. Probado con/sin OC y sin afectar la versión anterior ni datos históricos.

## 2026-12-09 · Arauco · work/recepcion-rut-receptor
- Distingue emisor y receptor en formulario, OCR y guardado. Vínculo de la factura con su centro comprador, sin particiones de inventario ni cambios en histórico. Activación gradual: el Preview nuevo aplica la regla; los despliegues anteriores no se bloquean al no declarar el dato todavía.
- Probado con las funciones canónicas de confirmación: receptor inválido no mueve stock con/sin OC; dos compradores autorizados comparten inventario y el reintento no duplica.

## 2026-12-09 · Arauco · work/administracion-centros-negocio
- Agrega un catálogo de centros y su selector por cliente, con RUT validado y permisos por rol. No crea centros reales ni cambia recepciones. Pendiente: activar migración, confirmar el tratamiento contable por receptor y verificar el recorrido autenticado.

## 2026-12-09 · Arauco · work/navegacion-regreso-modulo
- Corregido el clic repetido de todo el menú principal: se limpia la sede/campaña/cliente de la URL y se reinicia la vista del módulo. Regresión cubre todos los módulos principales sin tocar la acción de Recepción.

## 2026-12-09 · Arauco · work/inicio-levantamiento-contextual
- Las tres campañas abiertas actuales son directas. Inicio ya no muestra levantamientos sin tareas, ni un acceso genérico fuera de campaña. El botón abre la ficha de levantamiento o el listado de campañas si corresponde. Se retira el contador de correo de Inicio sin tocar el envío.
- Sin cambios de datos, permisos o producción.

## 2026-12-09 · Arauco · work/entregas-contadores-exclusivos
- Caso observado: 10 guías en tránsito y ninguna antes de salida; el contador anterior las agrupaba. Se separan ambas etapas en Inicio y seguimiento sin alterar guías ni saldos. Incluye regresión de paso preparación → tránsito → entregada.

## 2026-12-09 · Arauco · work/entregas-sobrante-ruta
- Formulario con ajuste opcional, saldo confirmado por la base y justificación interna. El registro usa la firma y el flujo actual. Consume sobrantes de paradas anteriores dentro de la misma ruta, campaña y contrato, sin doble consumo ni movimiento nuevo de bodega.
- Probado en PostgreSQL aislado: una parcial deja saldo, dos guías lo consumen una sola vez, exceso/usuario ajeno/sin motivo/presupuesto insuficiente se bloquean; motivo privado e inventario intacto.
- Pendiente: activación aislada y validación del formulario y la guía exterior; no aplicar a la base compartida sin autorización independiente.

## 2026-12-09 · Arauco · work/entregas-permiso-asignado
- Objetivo: alinear el permiso de registro con la asignación de la ruta.
- Hecho: habilitar Gerencia en la acción de registro y en el RPC; permanece la validación de asignación de cada guía. No se altera el rol personal ni el flujo de stock.
- Archivos: dispatch-actions, migración SQL, qa-dispatch-mobile, STATE y DECISIONES.
- Probado: en PostgreSQL de prueba, el asignado registra con firma y auditoría; otro usuario, ruta no iniciada, perfil inactivo, excedente y doble confirmación no escriben otra entrega.
- Pendiente: validación autenticada del guardado y del PDF; no aplicar a producción sin autorización.
- Nota para Claude: el proyecto QA existente no tiene el esquema de rutas ni el RPC. Los códigos de operario son otro alcance.

## 2026-12-09 · Arauco · work/entregas-seguimiento-rutas
- Objetivo: mostrar al supervisor la ruta preparada aunque la entregue otra persona; conservar comunas según la campaña en Preparación.
- Hecho: tras marcar preparada, En entrega muestra Pendiente de salida con el responsable. Solo quien entrega conserva Iniciar ruta; la operación no cambia por visualizar. Preparación deriva comunas del contexto filtrado sin encerrar el selector al primer filtro de comuna.
- Archivos: DispatchDeliveryModule, DeliveryRoutesModule y qa-dispatch-mobile.
- Probado: ruta de diez paradas y responsable cotejados en la base sin cambios; pruebas del contrato de vistas y del filtro contextual. Pendiente: confirmar ambas vistas con sesión real.
- Nota para Claude: el consolidado de preparación y la hoja de ruta aún no se unifican; no confundir visibilidad de una ruta con iniciar el despacho.

## 2026-12-09 · Arauco · work/recepcion-cotejo-y-retorno
- Objetivo: evitar decisiones de faltantes con un documento que no corresponde y volver a OC pendientes en un clic.
- Hecho: cotejo detiene el formulario si el RUT no corresponde o el folio ya aparece registrado para el mismo emisor y tipo; el guardado existente sigue siendo la protección final. Al confirmar con OC o pulsar Recepción se muestra la lista de pendientes. El ingreso existente conserva la asociación OC/campaña. El campo de días permite borrar el cero.
- Archivos: ConnectedReceiptModule, ReceiptPaymentFields, OperationalApp, API de contexto de recepción, receipt-document-check y qa-receipt-integrity.
- Pruebas: casos de RUT distinto, duplicado normalizado, otro proveedor con el mismo folio, folio nuevo e identificación incompleta. Pendiente: prueba autenticada de la pantalla en Preview.
- Nota para Claude: no se migró la base. Varios folios por OC y el costo antes/después en Kardex siguen pendientes; no reutilizar una factura para demostrar recepción parcial.

## 2026-12-08 · Arauco · work/clientes-historial-entregas
- Objetivo: separar la guía histórica de la operación de Campañas.
- Hecho: el historial del contrato distingue guías operativas por campaña y referencias históricas. La guía 392 se enlaza solo desde Galvarino en el período documentado. Sin escrituras a la base.
- Archivos: InstallationDeliveryReconciliation, ClientInstallationsModule, CampaignsModule, installation-delivery-report-actions, client-delivery-history y qa-installation-delivery.
- Probado: recorrido lógico con sedes de dos clientes en una misma campaña, deduplicación, guía sin campaña y referencia histórica. Falta prueba autenticada en Preview.
- Nota para Claude: reutilizar el filtro por ID de instalación y no cargar historial en Campañas.

## 2026-12-08 · Arauco · Planificación
- Se separó el listado por estado y se retiró Levantamientos del menú general. El detalle conserva el acceso solo cuando corresponde y la vista del requerimiento directo.
- Archivos: OperationalApp y CampaignsModule. No modifica datos, estados ni cálculos de campaña. No desplegar producción.

## 2026-12-08 · Arauco · work/clientes-historial-entregas · Abastecimiento
- R01: dos OC en borrador sin recepciones; el listado no dejaba ver los requerimientos con compra pendiente cero.
- Las líneas permanecen visibles. El estado se deriva del saldo que lee la app y del estado real de la OC. El acceso directo reutiliza la vista sin titularla Levantamientos.
- Archivos: ConsolidatedSupplyModule, OperationalApp, campaign-supply-balance, load-campaign-supply-balance y qa-material-circuits.
- Prueba: 8/48/16 con borrador, emisión, recepción parcial/completa y cobertura por guías. No modifica compras, recepción, stock ni configura producción.

## 2026-12-08 · Arauco · work/abastecimiento-alcance-necesidades
- Objetivo: separar la consulta por instalación del consolidado masivo.
- Hecho: se conserva el ID al navegar; la consulta de sede se acota en servidor y el consolidado mantiene el motor de compra existente. No cambia datos, inventario, recepción ni producción.
- Archivos: page, OperationalApp, CampaignsModule, ConsolidatedSupplyModule, SiteSupplyNeeds, supply-scope y qa-material-circuits.
- Probado: enlaces de sede y campaña, exclusión de 29 sedes y de otra campaña, y rechazo de un enlace inválido sin ampliarlo a toda la campaña.
- Pendiente: validar la pantalla autenticada en Preview. Nota para Claude: no repartir OC ni stock de toda la campaña entre sedes sin una regla de asignación aprobada.

## 2026-12-10 · Arauco · work/clientes-ficha-unificada
- Objetivo: una ficha de cliente/contrato; edición del cliente en línea con selector de centro; contrato único se abre directo. Nombre y presupuesto neto mensual se guardan en una sola actualización. Cada sede abre directamente su matriz de máximos/periodicidad; se conserva el acceso a sus datos, historial y excepciones.
- Archivos: `ClientsMasterView.tsx`, `ClientInstallationsModule.tsx`, `src/app/client-structure-actions.ts` y `tests/qa-unified-client-sheet.mjs`. Sin migraciones, sin cambios a inventario, reglas de campaña o pasos de Recepción.
- Validación: línea base reproducida en la ficha Dirección del Trabajo. Preview de código `7e12ccb`: compilación, tipos y regresión de `prebuild` completados, incluidas las tres comprobaciones estáticas nuevas. [Preview verificado como listo en Vercel](https://alemsi-materiales-ey9as8cp4-alemsi.vercel.app/?vista=clientes). Pendiente: recorrido autenticado en escritorio y móvil, guardado y retorno a la ficha; no se escribieron datos. El repositorio del Método mostró cero issues abiertas y cerradas; se usaron sus archivos `docs/METODO.md` y `PORTAFOLIO.md`. No fusionar ni publicar sin autorización. Claude Code: continuar en esta rama; revisar el diff contra `2a561da` y la evidencia `work/qa-ciclo-completo-20261210@c04858b`.

## 2026-12-10 · Arauco · Pestañas dentro de la instalación
- Rama `work/clientes-ficha-unificada`, código `2af7637`. La lista del contrato ofrece una sola entrada por sede. Al abrirla aparecen Datos de la instalación, Materiales y periodicidad e Historial y excepciones. El presupuesto sigue a nivel contrato; no cambia la selección de materiales ni la forma de guardarlos. Se avisa antes de descartar ediciones no guardadas. No se modificaron datos ni producción.
- Archivo: `src/components/modules/ClientInstallationsModule.tsx`. Comprobado en código: una acción por instalación, tres pestañas internas, ID de sede conservado al abrir la matriz y selector de materiales intacto. Falta verificar con sesión iniciada en [Preview](https://alemsi-materiales-dj1h27a8t-alemsi.vercel.app/?vista=clientes), incluidas dos sedes y ancho móvil.

- Primer build detenido por una prueba estática que buscaba el botón anterior. En `aec937e` se actualizó la prueba para verificar el ingreso a la ficha y la sede correcta al abrir la matriz. El enlace anterior quedó reemplazado por el Preview de esa corrección.

## 2026-12-10 · Ficha de instalación sin navegación duplicada
- Arauco · `work/clientes-ficha-unificada`. Una sede abierta muestra solo sus secciones y acciones. Buscar instalación y Guardar y anterior/siguiente quedan en la matriz general. Enter dentro de la sede no navega a otra. Selector de materiales sin cambios; no se modifican datos ni producción.
- Archivos: `ClientInstallationsModule.tsx` y `tests/qa-unified-client-sheet.mjs`. Pendiente: compilación y prueba autenticada en escritorio/móvil. El Preview de esta revisión reemplaza los enlaces anteriores para este flujo.

## 2026-12-10 · Verificación de `147020e` · Claude Code
- Commit probado: `147020e` (`work/clientes-ficha-unificada`), en un checkout aparte. Evidencia **local**: `tests/qa-unified-client-sheet.mjs` 5/5. `npm ci` y `npm run build` completos: 27 suites del `prebuild` con 0 fallos y compilación de Next.js correcta, usando variables Supabase ficticias, sin base de datos ni escrituras. Revisión de código: una acción «Abrir instalación →» por sede y tres pestañas en la sede. Buscador y «Guardar y anterior/siguiente» solo existen en la matriz general. Dentro de la sede, Enter en la última celda guarda, pero no cambia de sede. El selector de materiales no tiene cambios. No se encontró fallo reproducible y no se hizo ningún cambio de código ni redespliegue.
- Evidencia **Preview**: ninguna. `alemsi-materiales-nrrxt1876-alemsi.vercel.app/?vista=clientes` abre en Responsively (iPhone 12 Pro, iPad, MacBook Pro) la pantalla «Log in to Vercel» de la protección de despliegues, antes del login de ALEMSI. Bloqueo: falta que el usuario inicie sesión en Vercel dentro de Responsively. Luego quedan pendientes las tres capturas y el recorrido en Dirección del Trabajo → Centro de Conciliación y Mediación Laboral. No se confirmó a qué commit corresponde ese Preview.
- **Preview autenticado** (`nrrxt1876`, Responsively, con sesión iniciada por el usuario): recorrido Dirección del Trabajo → Centro de Conciliación y Mediación Laboral en iPhone 12 Pro (390), iPad (768) y MacBook Pro (1440). Las 12 sedes muestran solo «Abrir instalación →». Dentro de la sede están las tres pestañas, sin «Buscar instalación» ni «Guardar y anterior/siguiente», y ningún botón aparece cortado (en el iPhone las pestañas quedan una debajo de otra). Selector de materiales: 62 materiales, paginado 1/8 y con filtro. Enter en el buscador aplica la primera sugerencia como filtro y no cambia de sede ni guarda. Esta sede no tiene materiales configurados, así que Enter en las celdas de máximos solo quedó verificado en código. No se guardó ningún dato: «Guardar cambios» siguió deshabilitado tras la recarga. Capturas locales en `qa-reportes/ficha-instalacion-147020e/` (sin versionar).
- Incidente de prueba: Responsively replica los clics por coordenadas. Un «Limpiar» en escritorio cayó sobre «Agregar» en el iPad y agregó una bolsa solo en memoria. Se descartó con una recarga completa, sin guardar. No es un fallo de la ficha. No se confirmó qué commit sirve `nrrxt1876`. Sin cambios de código ni redespliegue.

## 2026-12-10 · Piloto móvil de Entregas · Claude Code
- Rama `work/clientes-ficha-unificada`, base `5ebd04a` (contiene `752f63b`), código `b01abe1`. Archivos: `DispatchDeliveryModule.tsx`, `dispatch-mobile-search.css`, `tests/qa-dispatch-mobile.mjs` y `tests/qa-dispatch-search.mjs`. Sin cambios de lógica operativa, datos, permisos, migraciones ni otros módulos.
- Pruebas locales: `qa-dispatch-mobile` 12/12 (4 nuevas: etapas en dos columnas sin desplazamiento lateral, filtro compacto y botones de escritorio, misma semántica de filtrado, acción junto a resultados con cantidad). `qa-dispatch-search` 14/14 (nueva: varias comunas suman con OR y se combinan con otros filtros con AND). `tsc` sin errores. `npm run build` completo: 27 suites del `prebuild` sin fallos.
- Preview de la rama (`alemsi-materiales-git-work-clientes-ficha-unificada-alemsi.vercel.app/?vista=entregas`), con sesión iniciada por el usuario y en Responsively. El enlace exacto del despliegue no se pudo obtener (sin `gh` ni conector de Vercel); las dos columnas solo existen desde `b01abe1`.
  - 320 (Nokia Lumia 520) y 360 (Moto G4): seis etapas visibles, «Pendientes material» en dos líneas sin cortes, sin desplazamiento lateral; botón «Comunas del recorrido (20) · Todas».
  - 390 (iPhone 12 Pro): idem. Filtro: «te» deja Temuco, Teodoro Schmidt y Toltén; elegir Temuco y Toltén baja 33 → 12 pendientes al instante, con «2 elegidas» y las mismas etiquetas en el buscador. Limpiar vuelve a 33; Listo cierra. Asignar ruta: «Agregar 0 paradas visibles» deshabilitado junto a «Designar ruta (0)».
  - 768 (iPad) y 1440: sin cambios visibles; etapas en línea y botones de comuna como antes.
  - No se pulsaron Preparar, Seleccionar, Designar ruta ni guardados. Capturas locales en `qa-reportes/entregas-piloto-b01abe1/` (sin versionar).
- Observaciones: a 360/390 la lista empieza en la primera pantalla, pero el botón «Preparar» de la primera instalación aún queda bajo el pliegue (criterio de la propuesta, no del alcance aprobado). Responsively recorta a veces el primer dispositivo de la vista Column y el Galaxy S8+ quedó trabado cargando; se usaron Moto G4 y Nokia. Pendiente: «Agregar N paradas» con rutas por asignar (hoy 0) y Escape en un dispositivo real.

## 2026-12-11 · Custodia del vehículo sin segundo egreso · Claude Code
- Rama `work/entregas-custodia-vehiculo`, base `1053cb0`, worktree aparte. Sin cambios en producción, base compartida, correo, despliegue, GI0068 ni GI0071.
- Migración `20261211180000_entregas_custodia_vehiculo.sql` (aditiva; redefine funciones de `20261209165500` y `regularize_dispatch_pending_v2`):
  - `dispatch_lines`: `custody_qty`, `missing_qty`, `not_required_qty`, `custody_returned_qty`, `custody_declared_at`.
  - `register_dispatch_delivery_v3` = v2 + declaración por línea en la misma transacción. Saldo no entregado = custodia + no encontrado; lo no requerido reduce el pendiente sin entregar.
  - `list_delivery_carryover_v1` / `register_dispatch_delivery_carryover_v1`: origen solo desde custodia declarada; consume `custody_qty` con candado y condición, sin salida de bodega ni cambio del pendiente ni del estado de la guía origen.
  - `return_vehicle_custody_v1`: único ingreso a bodega de la custodia, uno por línea; no toca el pendiente ni el estado.
  - `regularize_dispatch_pending_v2`: con custodia vigente se bloquea; con custodia declarada no admite Retorno a bodega ni Reasignación y no mueve stock.
  - `alemsi_legacy_unverified_stock` excluye las líneas con custodia declarada.
- App: modal de entrega declara por línea (en vehículo / no encontrado / no requerido); panel interno de custodia en Pendientes material con retorno físico; la guía del cliente no cambia. Si la base no tiene la migración, la entrega usa v2 como antes.
- Pruebas:
  - Aisladas en PGlite (Postgres en memoria, sin base compartida) con las migraciones reales, `tests/sql/qa-vehicle-custody.pglite.mjs`: 8/8 — parcial (bodega −2/−4 una vez, cliente 1/3, custodia 1/1), declaración obligatoria, faltante sin movimiento ni sobrante, traslado a otra sede (delta de bodega 0, solo guía destino, trazabilidad), pendiente origen intacto, reintento sin doble consumo, cierre de ruta sin cambio de stock y retorno único, regularización bloqueada.
  - `tests/qa-vehicle-custody.mjs` 6/6 (en prebuild). `tsc` sin errores. `npm run build` con variables Supabase ficticias: 28 suites del `prebuild`, 505 pruebas, 0 fallos; Next.js compila (aviso previo de autoprefixer en `globals.css`, no tocado).
- No verificado: `start_delivery_route_v1` no está versionada (la prueba usa un doble que registra la salida única); concurrencia real entre dos conexiones (PGlite es de una conexión; cubierto por candado consultivo y actualización condicionada); RLS/Supabase real; pantalla autenticada; resolución del faltante en revisión (sin flujo en este tramo); `registerDispatchDeliveryV1` (v2 directo, sin uso en pantallas) sigue sin declaración.
