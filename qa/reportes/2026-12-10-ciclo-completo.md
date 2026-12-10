# QA operativo ALEMSI Materiales V1 · 10-12-2026

**Estado: fase 4 parcial; circuito no certificado.** La sección de continuación al final reemplaza el estado de la prevalidación. Producción: [ALEMSI Materiales](https://alemsi-materiales.vercel.app/) en [`main@2a561da`](https://github.com/ale973cl/alemsi.materiales/commit/2a561dafc17fe40d920367ecfc788e77251d820f). El despliegue actual de Vercel mostró ese SHA y el dominio público. Se leyeron el método v6, PORTAFOLIO, STATE, DECISIONES, BITACORA e historial; las observaciones operativas de este informe son por interfaz, sin SQL, consola ni API de la app.

| Fase · paso | Resultado | Clics desde la vista indicada | Tiempo | Error exacto / evidencia |
|---|---|---:|---|---|
| 0 · Inicio → Consultar stock | ✅ Línea base leída | 1 | No medido a render completo | «15 materiales con stock»; «Saldo Kardex 609», «Reservado 0», «Disponible 609». Captura Bodega / Existencias. |
| 0 · Entregas → En entrega | ✅ Pendientes identificados | 1 dentro de Entregas | No medido | Ruta del 09-12-2026, 10 paradas: 8 en tránsito, 1 parcial y 1 conforme. Captura Seguimiento de rutas. |
| 1 · Administración → Clientes → Importar → Guía de uso | ✅ Flujo CSV identificado | 4 desde otro módulo | No medido | «Importación administrativa CSV. Sin cambios hasta confirmar.» y «Seleccionar CSV único». Guía: «Entrega contrato y prompt a la IA. Adjunta el contrato, bases o anexos en Meta AI, Gemini o ChatGPT y pega el prompt». No hay campo para cargar el PDF de licitación ni reconocimiento dentro de ALEMSI. El PDF específico tampoco llegó adjunto. Captura del importador. |
| 1 · Crear 4 clientes, centros, contratos e instalaciones | No ejecutado | — | — | Se preparó un CSV de muestra desde una licitación disponible; no se confirmó ninguna alta. |
| 2 · Stock base, máximos y conciliación | No ejecutado | — | — | No se alteró inventario. |
| 3 · Campaña, levantamientos y carencias | No ejecutado | — | — | No se creó campaña. |
| 4 · OC, recepción completa, exceso, faltante, reasignación | No ejecutado | — | — | No se guardaron OC ni facturas. |
| 5 · Entregas existentes, 3 totales, 2 parciales y sobrante | No ejecutado | — | — | No se firmaron ni cerraron las entregas existentes. |
| 6 · Indicadores y coherencia | Observación parcial | 0 al cargar Inicio | No medido | En Inicio: 10 registradas = 8 en tránsito + 1 conforme + 1 con incidencias; concuerda con En entrega. No valida cantidades o montos entre módulos. |

## Inventario inicial y esperado sin movimientos

| Artículo / dato | Mostrado al inicio | Esperado al detener | Lectura posterior |
|---|---:|---:|---|
| Saldo total Kardex | 609 | 609 | No repetida |
| Reservado | 0 | 0 | No repetida |
| Disponible | 609 | 609 | No repetida |
| Bolsa Vanni 70×90 | 28 | 28 | No repetida |
| Bolsa Vanni 80×110 | 6 | 6 | No repetida |
| WK-550 envase 1 L | 27 | 27 | No repetida |
| Guantes látex talla L | 108 | 108 | No repetida |
| Guantes nitrilo talla M | 54 | 54 | No repetida |
| Paño Spongi pack 3 | 51 | 51 | No repetida |

En tránsito: Pucón, Loncoche, Edificio Consistorial, Gorbea, Pitrufquén, Carahue, Nueva Imperial y Trovolhue. Parcial: Villarrica. Conforme: Freire.

## Hallazgos por impacto
1. **Alcance confirmado:** el PDF se procesa fuera de ALEMSI con el prompt de la app. ALEMSI recibe el CSV. No es un defecto que el importador no lea PDF directamente.
2. **Fricción:** «Copiar prompt para IA» no indica en el botón que la extracción sucede fuera del sistema; la aclaración está en Guía de uso. El encabezado de importación también se repite en dos niveles.
3. **Continuidad:** cargar el CSV preparado y leer el resultado del importador. No se modificó código ni se certificó el circuito.

## Cambios
- ALEMSI: ninguna alta, ajuste de stock, entrega, configuración, permiso, correo ni cambio de código.
- Método/portafolio: Casino Mamuil Malal en pausa según [`d71a912`](https://github.com/ale973cl/metodo-araucaniashop/commit/d71a912eeb0d4fb820adf1a132d89a581d3a6fc0). No se tocaron repositorios del Casino.
- Esta rama contiene documentación de QA; el entorno comprobado sigue siendo producción `2a561da`.

**Traspaso:** `work/qa-ciclo-completo-20261210` · última vista comprobada: Guía de uso del importador · evidencia: capturas de Inicio, Existencias, En entrega e importador durante la sesión · bloqueo: Chrome denegó la selección del archivo · siguiente acción: cargar en vista previa y comprobar validaciones.

## Continuación: extracción con el prompt de ALEMSI
Alejandro confirmó PDF → prompt copiado de la interfaz → CSV → carga en ALEMSI. Se usaron para la prueba preliminar las bases técnicas y administrativas disponibles de Aseo Nacional 2026, Comercial Santa Elena S.A. CSV UTF-8 separado por punto y coma, 15 columnas, 10 filas de instalaciones. Las bases identifican el licitante, el servicio y los sitios; no documentan RUT del cliente ni centros de costo. Se dejaron en blanco los campos no acreditados; el prompt no incluye columna de centro de costo. Se intentó cargar en «Seleccionar CSV único». Chrome rechazó la selección por falta de acceso a URLs de archivo de la extensión. ALEMSI no recibió el archivo: no hay resultado de vista previa ni registros creados.

## Continuación: operación desde ALEMSI

| Fase | Resultado verificado |
|---|---|
| 1 | Cuatro CSV entregados al usuario y cuatro clientes visibles en ALEMSI: SERNATUR, JUNJI, Subsecretaría del Deporte y Dirección del Trabajo (16 instalaciones). Alejandro realizó la carga. No se verificó asociación 2+2 a centros de negocio. |
| 2 | Matrices guardadas con cantidades positivas de las planillas: Deporte 17, SERNATUR 17, Centro Logístico JUNJI 17 y Dirección Regional JUNJI 19. Dirección del Trabajo no configurada. Presupuestos no ajustados. Toma física: «Toma física aún no habilitada». Stock base mediante recepción manual sin OC `Otro 91002610`: 10 artículos de 0 a 6, neto 118.506, IVA 22.516, total 141.022 CLP. El primer intento dio «Fecha del documento inválida»; al reingresar la fecha el documento quedó confirmado. |
| 3 | Campaña «Abastecimiento Temuco · diciembre 2026 a marzo 2027», 4 instalaciones de 3 clientes, 4 levantamientos completados. Carencia 70×90: 6+8+24+12 − 4 remanentes = 46; 46 − 28 libres = 18 por comprar. La camiseta 50×60 mostraba necesidad 17 − 6 = 11. Esponja: 38 − 6 = 32. |
| 4 · OC | Dos borradores creados sin correo: OC-20261210-851634 (Vanni, 18 paquetes, CLP 13.590 netos) y OC-20261210-C82C1C (La Estrella, 11 paquetes, CLP 28.237 netos). Esponja pendiente, sin proveedor primario. |
| 4 · A completa | Ingreso manual ficticio 91002611: 18/18, «Recepción confirmada, inventario ingresado. Estado Conforme, faltante 0». |
| 4 · B exceso | Ingreso manual ficticio 91002612: 12 frente a 11. Pantalla «Excedente +1»; servidor «La cantidad recibida excede el saldo de la línea de la OC». No se guardó el folio ni ingresó stock. |
| 4 · C parcial | Ingreso manual ficticio 91002613: 6/11; se eligió «Nueva OC otro proveedor». «Recepción confirmada, inventario ingresado. Estado Con diferencia, faltante 5». Falta completar la reasignación y un nuevo ingreso de 5. |
| 4 · PDF/OCR | No validado: casos A, B y C fueron por ingreso manual, no se adjuntaron PDF. |
| 5–6 | Pendientes despacho, firma, retornos, sobrantes, cierre y auditoría final. No se enviaron correos. |

### Conciliación de bodega
- Inicio verificado: 609; tras el documento base: 669; tras 18 paquetes Vanni y 6 La Estrella: 693 esperadas y observadas, sin reservas.
- Bolsa Vanni 70×90: 28 +18 = 46 observadas. Camiseta 50×60: 0 +6 stock base +6 parcial = 12 observadas. Excedente rechazado, delta 0.
- Inventario inicial: bolsa camiseta 50×60, cloro 5 L, desengrasante 1 L, WK-100 1 L, esponja abrasiva, lavaloza 1 L y 5 L, mantenedor concentrado 1 L, paño amarillo y trapero amarillo: cada uno +6 unidades comerciales. La camiseta luego recibe +6 adicionales.
- Registros nuevos: 1 recepción de stock inicial, 1 campaña, 4 levantamientos, 2 OC, 2 recepciones con OC. Se dejó sin confirmar una línea de compra de esponja y sin resolver el proveedor de la reasignación. 

## Continuación tras autorización del proveedor de prueba

- El consolidado volvió a mostrar 5 paquetes camiseta 50×60 por comprar, sin OC por recibir para ese saldo. Se seleccionó Todo Aseo Pucón solo en el documento de prueba, para esos 5 paquetes y las 32 esponjas. Se creó un único borrador `OC-20261210-5F40A1`, neto CLP 15.779, sin envío al proveedor. No se cambió el proveedor primario del maestro.
- Ingreso manual ficticio `91002614`: 5 paquetes a CLP 2.567 y 32 esponjas a CLP 92. Resultado visible: «Recepción confirmada, inventario ingresado. Estado Conforme, faltante 0». Kardex: 693 + 5 + 32 = **730**; reservado 0, disponible 730. No se probó OCR.
- Entregas → En entrega: ruta anterior del 9 de diciembre con 10 instalaciones (1 conforme, 1 parcial y 8 en tránsito). En GI0068 quedaron una lija y un envase de mantenedor. «Completar entrega» generó **GI-20261210-000071**, observada en Borrador; no se registró entrega ni firma. La guía original no se reemplazó.
- Pendiente: preparar y despachar el saldo y validar receptor/firma sin disparar correos; ejecutar los escenarios restantes y la conciliación final. El consolidado general de Bodega mezcla instalaciones de distintas campañas; para este recorrido se deben seleccionar solo las instalaciones de la campaña de prueba.

## Preparación y ruta de la guía complementaria

- GI0071 cambió de Borrador a **En preparación**. Se asignó una ruta de prueba con una sola parada, «Villarrica · prueba complementaria GI0071».
- En el [consolidado de la ruta](https://alemsi-materiales.vercel.app/rutas/63f50ffe-598d-437a-a115-bd1003423c4a/consolidado) coinciden los dos materiales con el saldo de GI0068: 1 lija y 1 envase de mantenedor VIVA WK-635 LPU de 1 L. Total: 2 unidades comerciales.
- «Marcar preparada» exige confirmar «Confirmo que revisé físicamente todos los materiales y cantidades del consolidado de esta ruta». Solo se verificó el consolidado digital. No se confirmó la revisión física, no se inició la ruta ni se registró receptor o firma. No se enviaron correos.

- Tras la aprobación de Alejandro para simular la revisión de carga, se reabrió y recargó el consolidado. La ruta de prueba ya mostraba **Preparada** y mantuvo ese estado; no se repitió la acción. Solo se cotejó la carga digital: 1 lija y 1 envase. No se inició la ruta ni se registró despacho, entrega o firma; no se enviaron correos.

## Salida simulada y control de correo

- Solo la ruta de prueba de GI0071 pasó de Pendiente de salida a **En tránsito**. Se abrió «Registrar esta entrega» y se comprobó que la guía complementaria muestra una lija y un envase, tal como indica el consolidado. No se registró entrega, firma ni correo.
- El formulario no muestra una opción para guardar sin correo. Revisión de solo lectura del commit desplegado `2a561da`: `registerDeliveryWithEmail` en `src/app/dispatch-actions.ts` exige un correo e intenta encolarlo después de registrar; `src/lib/email-queue.ts` omite por completo la cola si los datos contienen la marca QA-R01, que puede ir en el nombre del receptor ficticio porque se incluye en los datos del respaldo. No se usó sin confirmar la excepción a la instrucción de probar sin etiquetas.

## Resultado de la entrega simulada de GI0071

- Con autorización expresa de Alejandro, se usó QA-R01 solo en el receptor ficticio de GI0071, con correo de prueba en `example.invalid` y un trazo «X» simulado, no una firma de una persona. ALEMSI mostró «Entrega registrada». No se habilitó ni solicitó el envío de correo; el código desplegado omite la cola para esta marca. No se inspeccionó la cola mediante SQL ni API.
- El historial de guías firmadas incluyó GI0071. Al reabrir [la guía guardada](https://alemsi-materiales.vercel.app/despachos/10c7c22e-e714-4c4d-bd38-47bc8a372e6f/guia), persistían el receptor, la marca de firma y las cantidades: 1 lija y 1 envase VIVA WK-635 LPU de 1 L. En la vista de impresión horizontal, ambas líneas y la firma estaban en la primera página; Chrome generó una segunda con el pie. No se modificó la configuración ni se certificó el PDF descargable del historial.
- Bodega mostró saldo Kardex **728**, consistente con la línea base 730 menos 2 unidades comerciales, con cero reservas visibles para los dos productos (lija: 53; mantenedor: 107).
- **Bloqueo de cierre:** Entregas → Pendientes material todavía mostraba GI0068 con dos unidades pendientes, y GI0071 como «Entrega con observaciones · pendiente de entrega y firma» pese a aparecer firmada en su propia ficha. Se registró el desacuerdo de estados sin crear otra guía, regularizar como retorno/merma/pérdida/reasignación ni volver a descontar stock. Las demás entregas y escenarios no se certificaron.

## Lectura de PDF en Recepción sin OC

- Desde la interfaz de producción se seleccionó `Factura QA-900003 Comercial Masol.pdf` (documento ficticio, 3 KB). Se abrió la vista previa. La primera lectura mostró «Gemini rechazó la lectura (HTTP 503)». Al releer, ALEMSI propuso Comercial Masol, folio 900003, 8 packs del paño Spongi a CLP 940, neto CLP 7.520; coincidieron con el documento y la línea se vinculó al maestro. No se confirmó inventario ni se registró una factura adicional.
- Verificación operativa en Vercel, producción: `POST /api/receipts/analyze`, `receipt_gemini_http { status: 503, model: 'gemini-3.5-flash-lite', attempt: 1 }` en 2026-12-10 16:37:42 y 16:38:18 UTC (13:37:42 y 13:38:18 Chile). El mensaje de la aplicación proviene de `src/app/api/receipts/analyze/route.ts`; el código distingue 429 de 503. El registro no especifica la causa interna de Gemini.
- Vercel aloja `GEMINI_API_KEY` como secreto separado para Production y Preview. Google AI Studio mostraba actividad reciente en `lector-docs-gratis`, sin detalle por petición, y 0 solicitudes en `alemsi-materiales` para el último día. El aviso de créditos del panel no prueba la causa de estos 503 ni identifica por sí mismo el proyecto asociado a la clave desplegada. No se expusieron claves ni se cambió la facturación.

### Diagnóstico de intermitencia y topología

- Flujo: Recepción → Vercel `POST /api/receipts/analyze` → catálogo de Gemini → `generateContent` con la clave del entorno → propuesta para revisión. Guardar inventario es una acción separada.
- Las dos llamadas de producción de las 13:37:42 y 13:38:18 (Chile) registraron HTTP 503 en el primer intento de `gemini-3.5-flash-lite`. En la ventana disponible de 55 minutos, la consulta `receipt_gemini` no devolvió un 429. La revisión de siete horas quedó limitada por la retención de una hora de Vercel Hobby. El log guarda código/modelo/intento, no la causa interna ni el modelo del reintento exitoso.
- En el código desplegado, únicamente 429 espera y reintenta; únicamente 404 prueba otro modelo. Un 503 de Gemini termina la lectura y el API de ALEMSI devuelve 502 al navegador con el mensaje que incluye 503. Releer envía una nueva solicitud, que en esta prueba sí produjo datos sin cambiar el PDF.
- Google Cloud Console, proyecto `lector-docs-gratis`, mostró una ventana 07:45–13:45 de Chile con consultas del panel y sin `GenerateContent` ni 503 visibles. No confirma que la clave de producción pertenezca a ese proyecto ni a `alemsi-materiales`. No se cambiaron claves, proyectos ni facturación.
- Recomendación para una corrección posterior: reintentos acotados con espera creciente y variación para 503, y registro de estado estructurado, duración e identificador de solicitud cuando esté disponible, sin guardar claves, datos de factura ni texto del documento. Ver [guía oficial de reintentos](https://ai.google.dev/gemini-api/docs/troubleshooting#retry-strategy).

## Asignación de prueba a centros de negocio

- Con aprobación de Alejandro, por Administración → Clientes → Editar datos se guardó **SERNATUR y Subsecretaría del Deporte → ALEMSI Servicios** y **JUNJI y Dirección del Trabajo → Luis Díaz**. Se verificó el nombre del centro en la ficha posterior al guardado para cada uno. Se usaron los dos centros activos existentes. No se crearon centros, facturas ni movimientos de stock. No se ha verificado todavía el agrupamiento de reportes ni el flujo de compra con cada RUT.

## Navegación de Administración: cliente, contrato e instalación

- Reproduje en Dirección del Trabajo, sin guardar datos: Clientes → ficha → Abrir → Editar contrato. El contrato salta a una vista distinta con dos botones de guardado: «Guardar nombre» y «Guardar monto». El encabezado conserva «Editar datos», que vuelve al editor del cliente (razón social, RUT y centro), no a los datos del contrato. «Materiales contrato» abre la matriz por instalación con presupuesto solo de referencia. La fila tiene además «Editar» y «Materiales»: el primero lleva a datos de sede sin periodicidad visible; el segundo abre materiales de esa sede.
- Criterio de Alejandro: unificar centro y datos del cliente, datos del contrato, presupuesto mensual y acceso a sus materiales en una sola ficha, con secciones visibles, acciones inequívocas y retorno al mismo contexto. La periodicidad no es global al contrato: se configura directamente en cada instalación, junto a sus materiales y máximos. No se cambiaron código ni datos durante la verificación.
