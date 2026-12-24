## 2026-12-24 · Finanzas por cliente y campaña
- Presupuesto mensual autorizado en cabecera. Cada campaña individualiza máxima valorización mensual por instalación en matriz de meses con total y saldo disponible proyectado; no es gasto ejecutado. Finanzas no necesita acceso operativo a Abastecimiento o Entregas: consulta documentos entregados y facturas, con vencimiento y vínculo de origen solo cuando verificable.

## 2026-12-24 · Resumen sin duplicar motores
- Mostrar la valorización configurada en la ficha exterior de contrato y costo por instalación. Las tarjetas de Finanzas filtran la misma lista de facturas; sus montos usan saldo por pagar tras abonos y no se suman entre subconjuntos. Conservar colores con significado.

## 2026-12-24 · Presentación consistente de máximos mensuales
- En toda vista de configuración de materiales, usar «Acumulado mensual configurado» para la valorización de máximos de las instalaciones del contrato, no gasto ni entrega. Costo de sede incluido, cupo y saldo explícitos. Mostrar comparación con guardado solo al editar, sin duplicar iguales. Mantener esta nomenclatura en candidatos siguientes. No cambia motor ni autorizaciones.

## 2026-12-24 · Conciliación conservadora
- No inferir variante por el orden de texto ni por quedar una sola línea libre. Exigir identidad exacta normalizada o código inequívoco sin contradicción; asociaciones inciertas permanecen editables. El precio facturado se distingue del precio presupuestado en OC y se registra con su diferencia; los documentos de prueba no acreditan compras reales.

## 2026-12-23 · RUT receptor contextual en factura con OC
- Se verifica la empresa adjudicada de la OC desde su contrato/campaña y asignaciones de abastecimiento, no cualquier centro registrado. Se acepta consolidación de contratos con un mismo centro; se bloquea ausencia o centros múltiples con motivo. Las compras libres explícitas y recepción sin OC conservan validación vigente. Sólo se bloquea un RUT OCR si coincide con el centro de la OC.
- Migración 20261223124000_receipt_order_buyer_context.sql versionada y NO aplicada; añade guardia de nuevas facturas y cambios de RUT/contexto, sin modificar históricos ni stock. Antes de publicar el frontend contextual se necesita habilitar esta única migración y probar perfiles reales; si falta, el candidato informa que no puede verificar la OC, sin aceptar un centro ajeno ni escribir stock.
- Pendiente de revisión de permisos (fuera de este parche): interfaz sin OC ofrece Gerencia/Finanzas, pero `receipt_known_buyer_v1` actual limita el RUT de factura a Admin Total/Admin/Bodega. No se amplían permisos; probar con perfiles reales antes de decidir.


## 2026-12-23 · Confirmación de emisión directa
- La pregunta visible de generación indica expresamente «sin firma digital», sin asignar ruta y con impresión para firma manuscrita y digitalización posterior, sólo en modo directo activo. No cambia ninguna acción/validación.

## 2026-12-23 · Lectura de campañas en Preparación
- El nombre de la campaña ya no ocupa la columna de 24 px reservada al selector de las filas de instalaciones. Se separa la fila de resumen con nombre/ancho propio, cantidades y acción; en pantallas angostas el nombre y botón ocupan todo el ancho. Se conserva la apertura y filtro por ID de campaña; ningún dato, permiso o movimiento cambia. Se añade prueba de regresión visual del marcado y disposición.

## 2026-12-23 · Digitalización posterior de guías en papel
- Nuevo respaldo escaneado por folio en Entregas → Entregadas, para entregas registradas explícitamente sin firma digital. Roles de operación reales: Admin Total, Gerencia, Admin (Operaciones) y Bodega. PDF de hasta 4 MB, uno por folio; el documento original se preserva sin sobreescritura. Al adjuntar se registra autor, fecha, tamaño y auditoría; se descarga con acceso privado temporal. No se altera la guía, la recepción, el stock, la ruta ni la firma.
- Migración versionada 20261223123000_dispatch_paper_evidence.sql pendiente de autorización y aplicación. El Preview informa la falta de habilitación si no está instalada, sin fallar ni crear registro. Requiere prueba aislada y verificación autenticada posterior a aplicación autorizada. No tocar producción ni BD compartida durante la implementación.

## 2026-12-23 · Identificación de licitación en guías nuevas
- Se incorpora el código / ID de licitación del campo existente contracts.code en el PDF masivo de guías directas emitidas y en su guía individual mientras está pendiente de recepción. Si no se ha registrado el código, se informa; no se inventa uno ni se modifican documentos ya recibidos ni registros históricos.
- Se confirmó en la base compartida (sólo lectura) que las RPC issue_direct_campaign_dispatch_v1 y register_direct_campaign_delivery_v1 están habilitadas. Preview anterior 5029bd0 READY, compilación y 3/3 pruebas focalizadas aprobadas. Este cambio añade una verificación de fuente y preservación histórica; pendiente validar la compilación y una sesión autenticada.
- No se aplican migraciones, no se alteran movimientos de stock, no se cambia producción. Escaneo posterior sigue pendiente; impresión en papel y registro sin firma digital permanecen separados.

## 2026-12-23 · Guías directas para impresión masiva
- Desde Preparación o Guías generadas, la selección descarga un solo PDF corporativo con guías emitidas y cantidades de salida. La firma manuscrita queda en blanco; imprimir o descargar no registra recepción ni mueve stock. Se rechaza una selección incompleta, ajena, no emitida, recibida o asignada a ruta activa.
- En recepción directa se ofrece sin firma digital por defecto, conservando la constancia y el respaldo en papel para digitalización posterior. No se ha implementado carga de escaneo en este cambio. Las guías históricas conservan la evidencia existente.
- No se ejecutan migraciones ni se modifica producción. Las RPC de salida y recepción directa versionadas previamente requieren verificar su habilitación en la base compartida. Se agregan pruebas focalizadas de elegibilidad, selección y ausencia de escritura; compilación Preview por verificar.

## 2026-12-22 · Revisión del circuito con Alejandro (candidato integrado)
- Preparación entra a una sola campaña con su consolidado; se imprime antes de confirmar la preparación física, luego se pregunta si se generan todas las guías. Una instalación incompleta queda pendiente entera. Salida y recepción son eventos distintos; firma digital opcional al recibir, con constancia explícita si no se firma.
- Despacho extraordinario dedicado: maestro completo activo, solicitante, motivo y observaciones, autorización de Gerencia previa a emisión; reutiliza el mismo motor de reserva, correlativo, Kardex y recepción. No altera máximo mensual del cliente. Gerencia puede solicitar/autorizar otras solicitudes y emitir con prueba física; el código no permite autoautorizarse.
- Consulta de entregas por contrato: enlace al documento original por ID, sin asignaciones presupuestarias arbitrarias por instalación; presupuesto mensual global y total valorizado del rango. Responsables/oficinas y consulta de entregas son vistas dedicadas con ruta de navegación. Campañas cerradas no aparecen en necesidades y un acceso directo o solicitud de compra cerrada se rechaza.
- Cierre automático propuesto: una vez acreditadas todas las entregas, cobertura de requerimientos, resolución física y sin OC abierta. La migración y sus tests son aislados; las campañas antiguas se reconcilian solo con la misma validación. No se aplicaron migraciones ni se modificaron datos. Se requiere verificar la base y confirmar la intervención conjunta antes de publicar este circuito.
- Perfiles por función: catálogo de actividades fijo y configuración de cargos personalizados diseñada; no habilitar perfiles antes de conectar todas las funciones y RLS. La gestión de usuarios de Gerencia requiere invitación/corrección por identidad verificada (no extender claves compartidas). Admin Total conserva control de servicio y soporte; Gerencia operación y gestión de perfiles, Operaciones circuito diario, Supervisora su ámbito y directorio, Finanzas costos/facturas/vencimientos.

## 2026-12-22 · Precisión del motivo y la auditoría de máximos
- Si se modifica un máximo ya autorizado, la observación es el motivo obligatorio del cambio; no corresponde pedirla en alta inicial. El motivo queda en la auditoría del registro, con valor anterior/nuevo y actor/fecha. Acceso «Consultar cambios» por material e instalación desde editor y matriz, separado de entregas históricas.
- Se reutiliza activity_log y no se cambian datos ni migraciones. La consulta preserva alcance del contrato y la sede. Si no se puede confirmar el registro de auditoría, la interfaz informa la incidencia y no oculta el error. Pendiente validación real autenticada de lectura y guardado.
- Pruebas de compilación: se ajustaron aserciones de navegación y filtros a la separación por campaña sin eliminar protecciones de alcance. Producción administrativa continúa en `902f91d`.

## 2026-12-22 · Revisión de operación con Alejandro y Gerencia
- Producción administrativa verificada en `902f91d` (dominio alemsi-materiales.vercel.app, sin cambios en BD). La ficha central y el directorio comparten el origen cliente/contrato/instalación. El directorio queda al final del menú.
- En edición de materiales: ruta de navegación compacta, ficha central oculta mientras se edita; cupo autorizado, acumulado guardado, costo de sede, total proyectado y saldo con colores distintos. Exceso rojo en tiempo real. Sólo máximo mensual autorizado editable; observación opcional, histórico conservado en los registros de entrega y no mostrado en editor.
- Consulta de entregas independiente por contrato; menú Clientes antes de Materiales para Gerencia y Admin Total; indicadores de Inicio abren listado filtrado. Preparación elige una campaña y no mezcla sus instalaciones con otras; las guías se generan sólo para sedes completamente preparadas. Necesidades oculta líneas resueltas con evidencia final, no sólo por disponibilidad; facturas muestran vencimiento, días y pagos acreditados cuando la base tiene ese registro.
- Pendientes: validación autenticada de este Preview, cierre automático seguro de campañas, despacho extraordinario en pantalla completa con catálogo entero, solicitante/motivo/autoriza y autorización de Gerencia; no emitir ni descontar antes de autorización. Las tres migraciones de directas y regularización no se aplicaron; no promover la rama de trabajo completa a producción hasta validar la compatibilidad con base compartida.
- Primer build de `f3f135e`: recepción con 40 pruebas verdes, prueba UX esperaba clase anterior; ajustada para verificar nueva navegación. Próximo build pendiente.

## 2026-12-22 · Repaso de acuerdos y presentación a Gerencia
- Identificación de cliente y empresa adjudicada, código de licitación, orden territorial región → ciudad → comuna → dirección; ciudad central independiente de la ciudad de la instalación. Formato de extracción de 36 columnas compatible con 35 y anteriores.
- Contrato con ITO titular, segundo ITO opcional y pestaña Responsables y oficinas: lectura y edición por enlace a las fichas existentes, sin duplicar directorio ni datos.
- Presupuesto mensual global, sin distribución arbitraria por instalación: cupo, costo mensual de la instalación, acumulado guardado, proyección y saldo; la edición sustituye costo anterior para no duplicarlo. El exceso se destaca en rojo.
- Máximo mensual autorizado como única base en altas y cambios nuevos; la campaña define meses de cobertura. Configuraciones anteriores de más de un mes muestran su vigencia y equivalente; la conversión se ofrece expresamente y solo se guarda tras confirmar. Máximo histórico es referencia, no autorización automática.
- No se cambia base ni producción para esta revisión. No se habilitan las tres migraciones de guía/regularización pendientes. Preview y pruebas por verificar.

## 2026-12-22 · Revisión integral de cambios acordados con el cliente
- Alta y edición administrativas con una ficha única: empresa adjudicada desde el maestro, RUT validado, región/comuna con búsqueda, casa matriz y contactos de contrato separados de las instalaciones; si falla el segundo guardado, se permite recuperar el cliente ya creado sin duplicarlo.
- Directorio desde Inicio; contactos editables únicamente según alcance de acceso del perfil. Las migraciones 20261222085000 y 20261222093000 fueron aplicadas previamente a la base compartida; no se deben repetir.
- Comparación documental de 35 columnas sin sobrescribir datos; enlace directo a ficha existente y visual adaptable. El extractor administrativo no asigna materiales. Presupuesto no documentado se distingue de cero autorizado, sin inventar valores; saldo proyectado y alerta de exceso conservan el motor común.
- Correlativo de guías con confirmación interna, rol Admin Total y error visible. Las funciones de correlativo ya se habilitaron antes; no reiniciar secuencia. Códigos de entrega muestran estado de habilitación y no modifican datos históricos.
- Pruebas aisladas de ficha/importación/configuración: 35 aprobadas. Pendiente validación funcional autenticada y verificación del Preview integrado. Misma base compartida; no limpiar datos ni promocionar a producción durante estas pruebas.

- Recepción manual con y sin OC comparte cálculo de neto, IVA y total, conserva campos vacíos y referencia OC opcional; Gemini no cambia.
- Guías directas: confirmación de preparación completa por sede, emisión y salida de Kardex atómicas, sin ruta nueva. La recepción posterior registra cantidades y firma o declaración explícita sin firma, sin segundo descuento. Una sede incompleta conserva su necesidad de abastecimiento. Tanda y diferencias de preparación quedan identificadas.
- Regularización de entregas parciales por línea y diario de idempotencia: retorno físico comprobado, merma con razón, no encontrado en verificación y cancelación de reposición por exceso sin confundirlo con stock o recepción. Reasignación en ruta no habilitada: falta validar custodia y traslado atómico.
- Migraciones NUEVAS: 20261222104500_dispatch_line_resolutions.sql, 20261222140000_issue_direct_campaign_dispatch.sql y 20261222141000_register_direct_campaign_delivery.sql. No se ejecutaron en la base compartida. Deben pasar QA SQL, revisión de esquema y autorización antes de activarlas. El Preview de código no implica que hayan sido aplicadas.
- Pruebas locales integradas: 92/92 en 10 suites; QA SQL y compilación integral en Vercel pendientes. Verificación autenticada y operación física pendientes; producción sin cambio.

## 2026-12-22 · Comparar fichas existentes al importar
- El Preview compara datos documentados contra las fichas existentes por RUT, contrato e instalación: campos faltantes o diferentes se listan por separado, sin sobrescritura ni duplicación. Se deben completar desde la ficha autorizada; el CSV no se convierte en una edición automática.
- Bloqueo defensivo de escritura de asignaciones desde el importador administrativo. 20 pruebas de planificación/comparación aprobadas; pendiente validar vista autenticada y guardado real. Sin cambios en base ni producción.

## 2026-12-22 · Importación documental alineada con ficha administrativa
- Plantilla de 35 columnas y extractor actualizados: adjudicación acreditada, casa matriz separada de instalaciones, fechas e ITO del contrato, responsable por sede. Revisión editable de datos extraídos y selección de empresa desde el maestro. No se alteran registros existentes ni materiales; faltantes visibles sin inventar datos. CSV histórico admitido, requiere completar adjudicada para cliente nuevo.
- Preview sobre la misma base, sin promoción ni cambios a registros. Validación de localización, adjudicación y contactos antes de guardar.

## 2026-12-22 · Actualización rápida de contactos de instalación
- Buscador por cliente, contrato, instalación y comuna, accesible desde Clientes y Despacho en terreno; solo edita nombre, RUT, teléfono y correo del responsable permanente.
- RPC acotada a las instalaciones autorizadas de Supervisora, Admin, Gerencia, Admin Total; no concede UPDATE general, no altera material, presupuesto, receptores, dirección ni guías. Registra cambio en bitácora.
- Migración 20261222085000 versionada; pendiente validación Preview y autorización de habilitación en base compartida. Selecciones territoriales escribibles con catálogo cerrado, sin texto libre.

## 2026-12-22 · Ficha de cliente y contrato (acuerdos reunión 21/12)
- Alta y edición administrativa: Empresa adjudicada desde el maestro existente, casa matriz (región/comuna dependientes, dirección, teléfono/correo), región del contrato, código opcional, fechas, presupuesto mensual autorizado y dos hitos responsables (nombre/RUT/teléfono/correo).
- Instalaciones: ubicación mediante catálogo 16 regiones / 346 comunas y contacto responsable, separado del receptor registrado en la guía. Se reutilizan columnas y metadatos existentes (sin migración). Conserva datos preexistentes, presupuestos y reglas ajenas al área.
- Matriz de materiales, periodicidad, saldo proyectado y alertas no se reemplazan; presupuesto contractual se conserva. Pendiente definir eventual asignación presupuestaria por oficina y validar acceso específico de supervisora para actualizar contacto.
- Preview, sin promoción ni cambios a registros; verificar alta/edición autenticada antes de producción.

## 2026-12-21 · Guías internas directas de campaña
- Confirmar materiales en Preparación muestra el consolidado y bloquea la edición de esa selección. Generar guía emite una guía interna por instalación preparada. Los pendientes no abastecidos se muestran por separado, sin crear guías vacías.
- Asignación de rutas nueva pausada en el flujo temporal; las rutas en curso y las guías históricas conservan sus reglas. El ajuste es reversible con NEXT_PUBLIC_ALEMSI_DIRECT_CAMPAIGN_GUIDES=0; los documentos directos ya emitidos conservan su acceso.
- No se cambian los movimientos de inventario ni el registro de firma con esta entrega. El momento del descuento físico para el modo directo requiere confirmar el hito de salida antes de modificarlo.

# Decisiones — ALEMSI Materiales

## 2026-12-21 · Entrega parcial: motivo y destino del sobrante
- Cada diferencia de entrega registra cuánto se recibió, cuánto faltó, el motivo y su resolución. La guía firmada conserva lo recibido; cerrar la ruta no convierte una entrega parcial en completa.
- Exceso de material en la instalación: el cliente no necesita la diferencia. El saldo se cancela para ese destino, sin compra ni segunda guía. El destino físico se registra aparte.
- Reasignación en la misma ruta: se usa un sobrante comprobado en la camioneta para otra parada. Vincular guía de origen, destino, material, cantidad y motivo. Respetar la cantidad autorizada y pendiente del destino. Solo computar como entregado cuando el destino recibe; no simular retorno ni descontar stock nuevamente. Si se resolvió toda la diferencia, se cierran las guías con lo entregado realmente.
- Sobrante no reasignado: queda por regularizar hasta confirmar el retorno físico a bodega. Si vuelve dañado, declarar merma en bodega con motivo escrito; no sumar al stock disponible.
- Material no encontrado: «Diferencia de carga · pendiente de verificar». Si no se vuelve a esa instalación, la constancia del cliente sigue mostrando entrega parcial y el motivo «No estaba todo el material previsto en la camioneta». No imputar pérdida sin validar conteo, carga y bodega; no registrar retorno ficticio. La necesidad no desaparece.
- Implementación pendiente: no alterar retroactivamente guías firmadas, inventario o datos de entregas de esta prueba.

## 2026-12-21 · Reserva de stock al preparar una guía
- Seleccionar una campaña o registrar una necesidad no reserva inventario, aunque la pantalla muestre suficiencia de stock libre.
- Una guía en «En preparación» debe tener reservadas de inmediato solo las cantidades que incluye. No se pueden ofrecer como stock libre a otras campañas o guías.
- Al registrar salida de bodega, se descuenta el inventario físico una sola vez. Si se anula antes de salir, se libera la reserva sin descontar físico.
- En una salida parcial, lo que no figura en la guía queda como saldo pendiente; una entrega confirmada no cubre cantidades que nunca se despacharon. No forzar entregas para liberar saldos.

## 2026-12-21 · Toma física por familias
- Asignar no congela stock. Al iniciar se fija una referencia operativa; la hoja permite anotar movimientos y declarar el saldo final. Al aprobar se agrega solo la diferencia; no se reescribe el Kardex. Cero escrito equivale a contado, no a vacío.

## 2026-12-20 · Recepción automática y manual
- Desde una OC se precargan proveedor y líneas sin volver a pedir justificación. La lectura Gemini deja inmutables los datos conciliados y el original; el ingreso manual pide completar únicamente los campos necesarios. Sin OC, la referencia libre es opcional y no reemplaza el motivo.

## 2026-12-16 · Cliente completo en preparación, ruta y entrega
- Decisión de Alejandro (llamada, 22:31–22:34): «si yo pido 100 y voy a entregar 100, se preparan 100… si la camioneta cae en 70, se preparan 70 y quedan 30 pendientes». Es la regla de asignación aprobada que pedía la nota del 2026-12-08.
- 1) Se prepara completo lo que pide cada cliente de la campaña, nunca repartido. 2) Si no alcanza, se cargan clientes completos y el resto queda pendiente entero. 3) La ruta no se confirma hasta que todos sus clientes estén completos. 4) Parcial solo por un elemento puntual que no apareció, con el faltante registrado.
- Ajuste de Alejandro (22:51): «Que la lógica se ejecute, pero tampoco imposibilite entregar menos.» La preparación sigue por cliente completo; en la entrega se puede entregar menos con motivo y el saldo queda pendiente en la guía. La guía antigua de Oficina Centro (3 unidades) no se anula por ahora.
- Versión final de Alejandro (22:52): «sí, déjalo así como dices. Que es coherente, tiene lógica y es operacionalmente productivo.» Preparar completo es la opción preferida y lo que propone el sistema, pero no bloquea un parcial válido: se puede preparar o entregar menos con motivo registrado. Si se piden 7 y se entregan 3, se registran 3, el inventario descuenta 3 una sola vez y quedan 4 pendientes; ni la sede ni la campaña se marcan completas mientras ese saldo siga sin resolver. Sin límite de un solo elemento.

## 2026-12-16 · Código de movimiento en cada recepción
- Decisión de Alejandro: sin OC se recibe con un código de movimiento que crea el sistema (MOV-AAAA-NNNNNN); quien recibe no lo escribe. Cada recepción guarda código, quién la hizo y motivo.
- Implementado en `20261216120000_todos_reciben_sin_oc_codigo_movimiento` (sin aplicar). Bodega carga stock solo en documentos sin OC; con OC sigue registrando y confirma Operaciones. Las recepciones históricas quedan sin código: no se modifican filas existentes.

## 2026-12-16 · Todos los usuarios reciben sin OC
- Decisión de Alejandro: todos los usuarios pueden recibir sin orden de compra, no solo Admin Total. Reemplaza la línea «Sin OC, Operaciones no carga stock» del 2026-12-14. Los demás límites siguen igual: sin cambios en producción fuera de los datos de prueba QA-ALEMSI.
- Estado del código: implementada en la rama con `20261216120000` (ver entrada siguiente); `20261214200000` queda reemplazada y no debe aplicarse después de `20261216120000`.

## 2026-12-14 · Operaciones no depende de Gerencia
- Sin OC, Operaciones no carga stock: el cotejo de un documento sin OC queda en Admin Total, Gerencia y Finanzas, como en producción. Operaciones sí puede dejarlo registrado y pendiente.
- Decisión de Alejandro: Operaciones recibe y carga stock sola, firmado por quien recibe. Gerencia es monitor y observador: se informa, puede asignar tareas, no aprueba cada recepción. Reemplaza la separación registrar/confirmar del 2026-12-10 para el perfil Admin. Ajustes de inventario y diferencias factura vs registro se destacan para Gerencia.

## 2026-12-10 · Recepción autorizada en Production
- La confirmación resguarda host Supabase exacto. Las autorizaciones para registrar una factura y confirmar inventario se mantienen separadas; la lista de destinatarios se aplica en todos los entornos.

## 2026-12-10 · Base única y cambio diferencial
- Usar solo `vxqxbjkttymgvyskzheu`. Mantener V2 para la app publicada; confirmación única V3 en Preview requiere el ref declarado. La vieja limitación de una factura solo se relaja al activar explícitamente parcialidades. La validación del saldo por línea precede el registro.

- 2026-12-08: Campañas conserva solo el trabajo operativo. Los documentos históricos pertenecen a la ficha del cliente, agrupados por instalación y período. Pueden existir sin campaña y no se incorporan al inventario ni al saldo operativo. Una campaña compartida conserva su identificador y, vista desde un cliente, solo se muestran sus instalaciones. Usar una sola fila por ID de instalación.
- 2026-12-08: Planificación separa Campañas abiertas/cerradas de Matriz de materiales. Levantamientos solo se ofrece dentro de las campañas abiertas que requieren conteo; el camino directo conserva el requerimiento por instalación sin formulario de conteo.
- 2026-12-08: Abastecimiento conserva las necesidades aunque la compra pendiente sea cero. Una OC en borrador no se muestra como enviada; se distingue de una OC por recibir, del stock disponible y de la cobertura por guías.
- 2026-12-08: Desde una instalación, Ver necesidades conserva la campaña y la instalación. La consulta individual no prorratea stock ni órdenes compartidas. La compra masiva usa un acceso explícito a toda la campaña y el cálculo consolidado existente.
- 2026-12-09: Un RUT emisor distinto de la OC detiene el cotejo; no se muestran acciones de faltantes ni se permite confirmar. RUT + tipo + folio identifican el documento sin depender de la OC. Recepción abre OC pendientes en un clic y no cambia la asociación de campaña.
- 2026-12-09: Una ruta preparada no desaparece antes de salir: En entrega la muestra como Pendiente de salida a perfiles autorizados, con su responsable. La visibilidad no modifica permisos ni estado. En Preparación, las comunas provienen de las instalaciones disponibles bajo el filtro de campaña/cliente.
- 2026-12-09: El perfil Gerencia puede registrar una guía solo si integra su ruta activa asignada; el rol de la cuenta y los permisos para otras rutas no se modifican.
- 2026-12-09: El sobrante de una entrega parcial anterior en la misma ruta se puede usar en otra parada dentro de su autorización. Motivo y origen quedan solo en auditoría; la guía del cliente muestra lo entregado y no se genera una guía adicional.
- 2026-12-09: «Guías en proceso» solo cuenta antes de salida. Al pasar a «En tránsito», la guía cuenta exclusivamente en esa otra etapa, tanto en Inicio como en el desglose.
- 2026-12-09: El indicador de levantamientos en Inicio es una acción, no un indicador permanente. Aparece solo si hay trabajo pendiente de una campaña abierta con levantamiento.
- 2026-12-09: Volver a pulsar un botón del menú principal debe regresar al inicio de su módulo en un clic, sin conservar el detalle ni filtros de navegación.
- 2026-12-09: El centro de negocio tiene su propio RUT de titular y se asocia al cliente por selección. El RUT del receptor identifica la compra; recibir en stock general no reparte automáticamente las facturas ni el IVA entre clientes.
- 2026-12-09: Una factura solo ingresa a bodega común si el RUT receptor corresponde a un centro registrado. El emisor sigue validándose aparte contra el proveedor.

- 2026-12-09: Activación gradual del RUT receptor. Las versiones que aún no capturan el dato no se bloquean; el corte global requiere que el formulario activo lo incluya y que estén cargados los centros permitidos.
- 2026-12-09: El maestro de centros no es requisito de puesta en marcha: con cero centros se acepta un RUT receptor válido. Con uno o más, se exige coincidencia con el maestro.
- 2026-12-09: Recepción admite hasta 4 MB por documento antes del envío multipart. Una foto grande puede guardarse como copia optimizada, identificada como tal en la pantalla; los PDF no se modifican. Si el formato no se puede abrir, se ofrece JPG/PDF o el ingreso manual.
- 2026-12-10: Mantener el saldo de una recepción parcial en la OC original es una decisión explícita. La siguiente factura solo cubre el saldo, conserva trazabilidad por folio y no duplica existencias. Si no se elige, se mantienen las alternativas de cierre anteriores.
