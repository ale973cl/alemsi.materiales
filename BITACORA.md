## 2026-12-29 · Factura: referencia económica informativa
- Se consulta la misma valorización de entregas del motor financiero cuando Admin Total/Admin abre la recepción manual o completa OCR de una OC asociada. Advierte excedente registrado o configuración no verificada. No calcula una nueva valorización futura, no suma factura a entregas, no bloquea recepción, no altera inventario ni cambia permisos. El presupuesto de compromiso y efecto del costo ponderado requieren validación independiente. Candidato exclusivo de Preview.

## 2026-12-29 · Candidato de cierre (sin promoción)
- Se retiran ocho consultas no utilizadas por las vistas actuales; se conserva el informe histórico y su prueba de cálculo en memoria. Separación explícita entre impresión directa y asignación de las reservas sin ruta existentes; comprobación compartida UI/servidor. El visor y los PDF generados identifican el estado de recepción sin asumir conformidad; el índice de entregas conserva folios, fechas e incorpora saldo por material. Pruebas de regresión enfocadas, compilación integrada y recorrido posterior sobre Preview sin cambiar datos reales.

## 2026-12-24 · Elección de registro manual o digital al emitir guías
- Confirmado por Alejandro: botón manual emite y cierra operativamente cuando todas las necesidades están cubiertas, sin formulario ni firma digital; la modalidad digital espera recepción registrada y mantiene formulario posterior. Las guías preservan el modo de registro; campañas mixtas esperan todas las guías digitales antes del cierre. La campaña Araucanía de la prueba se reconcilió operativamente después de validar la salida de tres guías, sin introducir fecha ficticia de recepción. El guardián real ya fue integrado con autorización privada. Nuevo ajuste pendiente de QA y producción solicitada.

## 2026-12-24 · Integración del guardia histórico de cierre
- La base real conserva validate_campaign_close; bloqueó de forma segura el cierre operativo. Se integra la excepción únicamente mediante autorización privada en la misma transacción, después de validar todas las guías y salidas. La regla de cierre físico normal no se relaja. Se añadió una prueba que intenta cerrar manualmente una campaña incompleta y comprueba que el guardia lo rechaza.

## 2026-12-24 · Cierre operativo al emitir guías directas
- Alejandro confirmó que todas las guías directas emitidas completas cierran operativamente la campaña, sin esperar respaldo firmado. La guía mantiene recepción física independiente; se habilita digitalizar el papel después del cierre. No se generan nuevas salidas de inventario ni fechas de entrega ficticias. La migración de firma opcional de ruta ya pasó QA y se aplicó. Nuevo cierre pendiente de QA, migración y publicación autorizada a Producción.

## 2026-12-24 · Recepción con firma en papel opcional para rutas existentes
- La guía deja fecha/hora de recepción en blanco al imprimir antes de la entrega, diferenciada de emisión. Registro sin firma digital seleccionable en guías directas y de ruta; mismo motor de entrega de ruta y dos modos explícitos, sin generar otra salida de inventario. El PDF firmado se conserva como respaldo. Se preparó migración 20261224150000, pendiente aplicar después de la validación del candidato. Usuario solicitó publicar a Producción el candidato revisado.

## 2026-12-24 · Corrección de render y habilitación de base
- El cargador de pruebas usa la extensión real de cada archivo TypeScript para distinguir genéricos de JSX. Filtro de compras conserva lógica sin flecha genérica ambigua. Migraciones de respaldo de guía y lectura de responsables habilitadas y verificadas; no se modificó stock ni documentos históricos.

## 2026-12-24 · Habilitación de receptor y separación de consulta financiera
- Migración 20261223124000 aplicada por instrucción expresa. Funciones y trigger presentes; ambas OC de prueba verifican su receptor, sin recepciones ni movimientos de stock. Se retira lector experimental de la consulta de facturas; la recepción operativa conserva su lector multipágina. El render de regresión conserva las comprobaciones y ahora informa el archivo si falla.

## 2026-12-24 · Facturas, vencimientos y fotografías de varias hojas
- Finanzas: reemplaza resumen de compras por contrato por consulta de facturas, sus materiales, recepción y documento. Vencimientos filtran proveedor y sus importes; fecha comercial conocida clasifica como vencida/por vencer sin confundirse con falta de fecha.
- Recepción: reúne las fotos de un mismo folio en un PDF ordenado, cuenta páginas y exige lectura completa antes de proponer datos. No confirma inventario automáticamente.
- Migración de lectura de responsables preparada (solo nombres de recepciones accesibles a Finanzas y administración); no aplicada. Sin cambios de datos ni producción. Preview pendiente de validar.

## 2026-12-24 · Finanzas: respaldo de importe entregado
- El importe entregado abre las guías finales incluidas en la valorización, agrupadas por instalación y enlazadas al documento exacto. No se alteran cálculos, permisos, datos ni producción. Preview pendiente de verificar.

## 2026-12-24 · Finanzas: matriz mensual por campaña
- Se mantiene la matriz aprobada (instalaciones en filas, meses en columnas, total y saldo disponible proyectado al pie). Se actualizan las dos aserciones de presentación heredadas al texto vigente, sin eliminar controles de importes ni permisos. Preview pendiente de verificar; producción y base sin cambios.

## 2026-12-24 · Consumo por campaña, matriz de meses y facturas consultables
- Cabecera cliente muestra presupuesto mensual autorizado (contratos activos, separados cuando hay más de uno). Por campaña: presupuesto y máximo del período con meses explícitos, saldo disponible proyectado, instalaciones en filas y meses en columnas, total/saldo al pie. En ejecución se separan requerido, entrega valorizada a precio vigente y diferencia; no se duplica saldo si coincide. Cuando hay varias campañas, control entre campañas agrupa meses consecutivos de métricas idénticas sin sumarlos y conserva solapes. Vista móvil sin desplazamiento horizontal y paginación de meses largos.
- Finanzas consulta solo guías físicamente entregadas y su documento; elimina accesos a módulos operativos de abastecimiento/entregas. Historial de compras añade búsqueda por proveedor, cliente de origen OC, rango de fecha, vencimiento de la API de pagos existente y campaña/contrato cuando el vínculo es inequívoco. No inventa cliente ni fecha si falta, y no modifica importes o pagos.
- Cierre automático pendiente: se verificó en solo lectura que «entrega diciembre 2026» posee 2 guías con evidencia, 0 faltantes, 0 líneas pendientes y 0 OC abiertas; sigue Abierta porque falta habilitar migración 20261222190000. No se cierra ni migra sin autorización. Seis pruebas focalizadas aprobadas, build pendiente.

## 2026-12-24 · Saldos exteriores y filtros de Finanzas
- Ficha exterior del contrato: cupo mensual autorizado, acumulado mensual configurado y saldo disponible; cada instalación muestra su costo mensual configurado. Consulta la misma matriz efectiva una vez al abrir/volver del editor, sin escrituras ni cálculos duplicados. Si faltan precios o vigencias informa valor incompleto.
- Finanzas: tarjetas de pendientes de pago, vencidas, por vencer (5 días) y sin vencimiento configurado, con saldo monetario y cantidad. Cada selección filtra exactamente sus facturas; vencidas y próximas son subconjuntos del total pendiente, no sumas adicionales. Pagadas y sin costo se excluyen del pendiente; abonos y datos reales intactos.
- Once pruebas focalizadas aprobadas; fixture de Finanzas compilado, verificación autenticada visual y despliegue nuevo pendientes. No se cambia producción.

## 2026-12-24 · Vencimientos legibles y valorización mensual configurada
- Finanzas: tarjetas de vencimientos con alto según contenido, saldo/total/abono legibles, filtros por estado, paginación sin scroll interno y diseño de una columna en móvil. La operación de pagos y sus datos no cambian. Componente compilado en fixture local; prueba visual en sesión autenticada aún pendiente.
- Materiales: ficha de instalación y matriz del contrato muestran cuatro indicadores, incluido «Acumulado mensual configurado» (máximos valorizados, no compras ejecutadas), costo de esta instalación ya incluido y saldo disponible. Solo al cambiar una configuración se compara con el monto anterior. Se conserva motor y bloqueo al exceder. Seis pruebas focalizadas aprobadas, build integrado pendiente. Recepción Preview reactivada mediante tres variables de rama, mismo proyecto Supabase, sin alterar producción ni datos históricos.

## 2026-12-24 · Entrega directa visible e importes de recepción
- Preparación identifica entrega directa sin ruta, orden de impresión/conformación/emisión, motivo visible del bloqueo y acción de generación dentro del pie accesible. Confirmar instalación final individualmente también presenta emisión. Mantiene validaciones de stock, instalación completa y permisos; no se genera ninguna guía por visualizar/imprimir.
- Recepción con y sin OC: importes ausentes quedan editables, no se sustituyen por cero. Se usa información aritmética comprobable de líneas; si el encabezado en cero contradice líneas positivas no se inventa IVA ni se bloquea el total. Diferencia facturada respecto de precio OC se conserva. 18 pruebas focalizadas aprobadas; nuevo build pendiente. Producción y base intactas.

## 2026-12-24 · Conciliación de variedades en factura
- Mantiene color, medida, contenido por paquete y código; permite reordenamiento exacto de palabras, espaciado de medidas y unidades terminales de facturación. No asigna automáticamente variantes ambiguas ni usa la lista de candidatos restantes para resolver duplicados. El OCR transcribe cada fila por separado y no completa características ausentes.
- Prueba local: las siete líneas de Winkler más Fábrica de Bandejas concilian sus variantes; se rechaza color/medida/envase contradictorio o coincidencia duplicada. Factura simulada Winkler corregida con precio referencial $845 del trapero azul; neto $12.080, IVA $2.295 y total $14.375. La OC conserva su precio original cero. 12/12 pruebas focalizadas; compilación integra aún pendiente. Sin tocar datos reales.

## 2026-12-24 · Integración del receptor contextual con guías directas
- Se retoma la misma rama de Preview. Ajuste de regresión: con OC exige el identificador purchaseOrderId y la comprobación contextual del RUT antes de confirmar; sin OC conserva validación anterior. Se verifica también la guarda SQL. El build anterior detectó una aserción desactualizada; nuevo build pendiente.
- La base compartida conserva las RPC de emisión y recepción directa; migraciones del RUT receptor y respaldo en papel siguen pendientes. Producción y datos intactos.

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

## 2026-12-22 · Directorio vinculado a la ficha y a la licitación
- El responsable se lee y guarda en la instalación existente (base_data.responsible_contact), relacionada por contrato y cliente. No se crea un directorio duplicado. Desde el cliente se abre su directorio filtrado por ID; desde la instalación o comparación documental se abre la ficha exacta, y Administración acepta el enlace de retorno al cliente.
- Las cuatro referencias (nombre, RUT, teléfono, correo) se evalúan por separado: instalaciones incompletas identificadas con campos faltantes. El CSV de licitación alimenta el contacto de instalaciones nuevas; contactos ausentes no bloquean la carga, se indican antes y después para completar manualmente. Los datos existentes no se sobrescriben: el documento señala campos disponibles para revisar.
- No se reutilizan receptores de guías ni ITO de contrato como contacto permanente. Sin migración ni modificación de registros, misma base compartida. Pruebas y compilación del Preview pendientes.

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

# Bitácora — ALEMSI Materiales

## 2026-12-21 · Recorrido de Clientes, Recepción, Entregas y Nueva campaña
- Clientes: Alejandro verificó en Preview la confirmación visible de «Guardar monto». El alta usa el mismo patrón; sigue pendiente verla en pantalla sin crear datos de prueba. Recepción manual: correcciones de IVA, total y entradas vacías subidas; pendiente prueba de interfaz.
- Entregas: el responsable figura en la tarjeta cerrada. Un perfil autorizado a ver una ruta ajena consulta; los botones de ejecución conservan la asignación y sus validaciones. La confirmación de preparación va dentro de ALEMSI y no inicia la ruta. El consolidado se usa en Preparación; pendiente confirmar el PDF visible. No se modificaron permisos ni inventario.
- Nueva campaña: selector agrupado por cliente y región, con tarjetas en grilla de hasta tres columnas y una en móvil. El bloqueo sigue por instalación en campaña abierta, no por cliente. Pendiente probar la grilla y el flujo en un teléfono de terreno con el usuario asignado.
- Pendientes separados de esta mejora visual: permitir seleccionar instalaciones independientemente de su frecuencia; convertir la cantidad mensual a la cobertura elegida sin multiplicar la cantidad ya configurada para esa cobertura; avisar 30 días antes del siguiente ciclo; evitar confirmar filas con cero unidades preparadas.
- Rama: `work/feedback-recepcion-consolidado`. Código de la grilla: `fa862ed`. Sin cambios en `main`, producción ni datos.

## 2026-12-21 · Toma física: hoja y referencia de stock
- Hoja previa por familias del Maestro, 12 líneas por página, cantidad encontrada y espacios para movimientos, folio y saldo final. Enter avanza por cantidades; doble Enter cambia página. Claude Code revisó la intervención: excluir líneas sin ajustes, identificar conflictos antes de escribir y mantener roles y aprobación. Función v2 aditiva conserva la v1.

- Revisión Claude Code: se alinea el acceso a Recepción con OC por rol, se aclara Bodega, y se distingue un fallo de carga de una OC inexistente. Sin cambios de permisos, datos o migraciones.
- Segunda pasada Claude Code: el PDF y ZIP de guías firmadas muestran sólo lo entregado, incluso cero; la guía sin firma conserva lo planificado.
## 2026-12-20 · Recepción automática y manual
- Acceso directo con ID de OC; bloqueo de campos conciliados en lectura automática y referencia opcional sin OC en el documento de recepción. Sin modificar stock, roles ni migraciones.

## 2026-12-16 · Claude · Todos reciben sin OC con código de movimiento
- Migración nueva `20261216120000_todos_reciben_sin_oc_codigo_movimiento` (sin aplicar): código MOV automático e inmutable, RPC `receive_without_order_v1` para Admin Total, Operaciones, Gerencia, Finanzas y Bodega, y quita el bloqueo de `20261214200000`. Acción, pantalla de Recepción y cotejo de Finanzas alineados.
- Pruebas locales (PGlite, sin base remota): por cada perfil, la recepción sin OC carga stock una vez, el reintento no duplica y quedan código, receptor, confirmador y motivo en receipts y bitácora. Rechaza motivo corto, OC, inactivo, anónimo y Bodega con OC. Prebuild 493/493.
- Preview: hasta aplicar la migración en la base compartida, «Recepción sin OC» responde que falta la migración. Aplicarla requiere autorización de Alejandro.

## 2026-12-16 · Claude · Prueba de punta a punta (solo lectura)
- Bloqueo de escritura: Preview comparte base con Production, las claves locales de Supabase están rotadas (401) y Responsively no estaba abierto. No se creó ningún registro QA-ALEMSI remoto ni se disparó correo, SII o impresión.
- Hecho: prebuild de `6977c9f` 492/492, recepción 34/34 y sonda PGlite por rol para recepción sin OC (fuera del repo). Se registra la decisión «todos reciben sin OC».
- Siguiente: alinear acción, pantalla y migración con la nueva regla; definir Bodega; luego recorrido cliente → materiales → OC → recepción → entrega → Toma Física en Preview con sesión de Alejandro.

## 2026-12-14 · Claude · Recepción sin OC
- Codex aplicó 20261214110000 en su versión d4ba175 (MD5 f5809f67…). El bloqueo sin OC se separa en 20261214200000_operaciones_sin_oc_no_carga_stock, pendiente de aplicar.
- Codex detectó que, con la migración sin aplicar, Operaciones podía cargar stock sin OC (registro con register_receipt_v2 + cotejo). Se agrega el bloqueo en reconcile_receipt_v2 y reconcile_receipt_installment_v1, en la acción y en la pantalla, más una prueba negativa. Migración sigue sin aplicar.

## 2026-12-10 · Arauco · Publicación de Recepción
- Admin Total confirma en un paso; Admin y Bodega registran parciales pendientes, que cotejan Finanzas/Gerencia. Migración diferencial aplicada. Sin envíos de prueba y sin habilitar SII. Prueba real de dos folios con 5 unidades revertidas.

## 2026-12-10 · Arauco · Tramo A
- Aplicado solo el diferencial de recepción: índice y RPC multi-factura, sin reejecutar migraciones históricas. Verificados el nuevo registro, ambos RPC V2 intactos, base sin cambios de inventario tras reversión y compilación. La captura móvil y el reintento de adjuntos permanecen en la rama; su prueba de operador pertenece a B.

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

## 2026-12-14 · Claude (Lautaro) · work/operaciones-autonoma
- Objetivo: que Operaciones reciba sin esperar a Gerencia, tras el recorrido QA en producción con datos ficticios.
- Hecho: recepción con OC registra y carga stock en un paso para Admin; botón «Cargar stock» para pendientes; textos sin «Gerencia o Finanzas debe cotejar». Migración sin aplicar con roles ampliados, bitácora para Gerencia y arreglo de Toma Física.
- Archivos: receipt-actions, finance-purchase-actions, receipt-transactions, ConnectedReceiptModule, migración 20261214110000, setup/inventory-count-tasks.sql, qa-receipt-integrity.
- Pruebas: PGlite con recepción completa, parcial en dos folios, reintento sin duplicar y Bodega rechazada (corren en el build de Vercel). Pendiente: aplicar migración con aprobación y repetir recepción desde Operaciones.
- Nota para Arauco: recepción sin OC sigue reservada a Admin Total; el informe por correo al cerrar sesión, el registro de personal por RUT y la Toma Física sin aprobación de Gerencia son pasos siguientes.

## 2026-12-16 · Claude (Lautaro) · work/operaciones-autonoma
- Objetivo: programar la regla de cliente completo tras la prueba de las 6 campañas (la tanda dio 3 de 7 a Oficina Centro).
- Hecho: propuesta de tanda por sede completa; servidor valida guía (completa, pendiente entera o un faltante con motivo), ruta (crear y marcar preparada) y entrega (máximo un producto pendiente, con motivo). Textos e inducción en español.
- Archivos: complete-delivery-rule, dispatch-actions, route-actions, DispatchDeliveryModule, PreparationBeforeGuideModal, DeliveryRegistrationModal, operational-induction, qa-complete-delivery-rule, qa-ux-contract, qa-dispatch-copy, package.json.
- Pruebas: 9 casos nuevos (Oficina Centro 7 unidades, reparto 70/50, ruta con parada a medias, entrega con dos faltantes); prebuild 502/502.
- Nota: sin migración; las funciones de base `assign_delivery_route_v2` y `prepare_delivery_route_v2` no validan la regla por sí solas, la validan las acciones de servidor.
- Ajuste 22:51: la entrega permite entregar menos con motivo (cualquier cantidad de productos); el saldo queda pendiente en la guía. Preparación y ruta siguen por cliente completo.
- Versión final 22:52: preparación y ruta aceptan parcial con motivo (sin límite de productos); la propuesta sigue siendo cliente completo. Nuevo `siteBalance` y pruebas del caso 7 pedidos / 3 entregados (descuento único de 3, 4 pendientes, sede y campaña no completas; con guía de 7 y entrega de 3, el saldo vuelve a bodega al regularizar). Prebuild 505/505, tsc limpio.
