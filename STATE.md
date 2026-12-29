## 2026-12-29 · Factura: referencia económica informativa
- Se consulta la misma valorización de entregas del motor financiero cuando Admin Total/Admin abre la recepción manual o completa OCR de una OC asociada. Advierte excedente registrado o configuración no verificada. No calcula una nueva valorización futura, no suma factura a entregas, no bloquea recepción, no altera inventario ni cambia permisos. El presupuesto de compromiso y efecto del costo ponderado requieren validación independiente. Candidato exclusivo de Preview.

## 2026-12-29 · Candidato de cierre: preparación, facturas y ruta reservada
- Base estable `a42ef3187f84f12322fe23e5e1cd8aacc4676886`, sin cambios en main ni base. Se elimina la carga del informe presupuestario que ya no se renderiza (seis consultas); Facturas conserva `FinancePurchaseRegister` y su API autorizada. Preparación no consulta catálogo ni usuarios que no entrega al componente (dos consultas). Entregas conserva esas cargas.
- La emisión directa manual/digital mantiene su bandera y flujo. En Guías generadas, únicamente reservas sin ruta y no directas pueden seleccionarse para asignar ruta; el servidor revalida antes de invocar el RPC de asignación, y conserva verificación de cobertura. Guías directas emitidas solo se imprimen/registran por su propio circuito; no pasan a rutas.
- La guía emitida pendiente, la entrega conforme, parcial y con observaciones tienen encabezados correspondientes al estado real en visor y nueva exportación. El índice ZIP añade ID, estado, líneas pendientes y saldo por material, sin mezclar unidades ni sobrescribir documentos existentes.
- Se verifican los contratos de recepción, preparación, cierre, trazabilidad y respaldo en pruebas locales aisladas. No se acredita recorrido autenticado real ni se modifican registros existentes. No se aplican migraciones ni se fusiona a producción. Validar candidato mediante compilación y revisión autenticada previa a una promoción autorizada.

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

## 2026-12-24 · Integración de entrega directa y RUT receptor
- Candidato sobre 659c4a9: corregida aserción del test de regresión para conservar validación explícita antes de inventario. Esperar compilación y pruebas completas. La base ya tiene las RPC directas; faltan migraciones 20261223123000 y 20261223124000 y recorrido autenticado. Sin cambios reales.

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
- Facturas: se confirmó que las tablas de vencimientos/pagos aún no existen en la base compartida; se prepara solo la migración de facturas y pagos, sin habilitar el antiguo motor económico global. Vencimiento comercial registrado cuando falta recepción SII, días restantes, pago parcial/total, comprobante, sin doble abono y sin movimiento de inventario. Prueba aislada de Finanzas y rechazo de Operaciones aprobada.
- Exclusivamente acuerdos de reunión y correcciones posteriores. Se retira el simulador Gemini/JSON de la matriz operativa incluso para Admin Total; su lógica de prueba aislada no tiene acceso en el flujo del cliente.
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

## 2026-12-22 · Directorio dentro del marco operacional
- Acceso `?vista=directorio` desde Inicio y menú, reutiliza filas y ficha de Proveedores; compatible con móvil sin scroll horizontal. «Empresas adjudicadas» sustituye el rótulo del maestro Centros de negocio; mantiene las mismas asociaciones.
- Contactos editables por perfiles activos solo dentro de las instalaciones accesibles según políticas existentes. Migración 20261222093000 pendiente de ejecutar después de prueba aislada; sin cambio de materiales, guías ni permisos generales.

## 2026-12-22 · Directorio en Inicio
- Acceso de consulta para perfiles activos, limitado por RLS a instalaciones autorizadas; detalle de dirección, responsable, teléfono y correo. Edición solo por perfiles habilitados.
- Migración 20261222085000 aplicada a base compartida sin cambiar registros. Prueba aislada de permisos/auditoría aprobada en 6283186; falta verificar sesión real.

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

# STATE — ALEMSI Materiales

## 2026-12-21 · Toma física
- Hoja previa por familias, paginación equivalente en papel y pantalla, captura por teclado. RPC v2 aditiva para iniciar con el saldo vigente y validar solo las líneas con un ajuste propuesto; no se cambia el flujo de Recepción ni permisos.

- Revisión Claude Code: se alinea el acceso a Recepción con OC por rol, se aclara Bodega, y se distingue un fallo de carga de una OC inexistente. Sin cambios de permisos, datos o migraciones.
## 2026-12-20 · Recepción automática y manual
- Se corrige el acceso desde Compras que perdía la OC. Con Gemini se bloquea lo leído y conciliado; sólo se editan las diferencias. Manual sin OC acepta referencia libre opcional sin vincular orden. Sin migración ni cambios en producción.

## Cliente completo en entregas · 2026-12-16 (versión final 22:52)
- Rama `work/operaciones-autonoma`. La tanda propone instalaciones completas: si el stock no alcanza para todo lo que pide una sede, la propuesta la deja pendiente entera y el stock sigue libre para la siguiente. Completa es lo preferido, pero no bloquea: se puede preparar y entregar menos, con cualquier cantidad de productos, siempre con motivo (marca «PARCIAL CON MOTIVO»; se sigue aceptando la antigua «FALTANTE PUNTUAL»).
- La ruta no se crea ni se marca preparada con una parada incompleta sin motivo registrado. En la entrega se puede entregar menos con motivo; lo no entregado queda como saldo pendiente de la guía.
- Coherencia: el inventario descuenta lo que sale una sola vez; el saldo de una entrega parcial vuelve a bodega solo al regularizarlo. La sede y la campaña no quedan completas mientras haya saldo (`siteBalance`, `campaignCloseGuard`). Caso 7 pedidos / 3 entregados cubierto por pruebas.
- Sin migración. Prebuild 505/505 local. La guía antigua de Oficina Centro (3 de 7, en tránsito) no se anula: él dijo «No anulen todavía».

## Todos reciben sin OC · 2026-12-16
- Rama `work/operaciones-autonoma`. Sin OC reciben Admin Total, Operaciones (Admin), Gerencia, Finanzas y Bodega; el sistema asigna el código de movimiento MOV-AAAA-NNNNNN y guarda quién y por qué. Bodega carga stock solo sin OC.
- Migración `20261216120000` sin aplicar; reemplaza `20261214200000` (no aplicar esa después). Prebuild 493/493 local.
- Pendiente: autorización para aplicar la migración en `vxqxbjkttymgvyskzheu` (la misma base que Production), prueba en Preview con datos QA-ALEMSI y visto bueno de Alejandro.

## Prueba de punta a punta · 2026-12-16
- Rama `work/operaciones-autonoma`, código `6977c9f`; Production sigue en `main` `2a561da`. Preview y Production usan la misma base `vxqxbjkttymgvyskzheu`, así que una recepción QA-ALEMSI desde el Preview movería stock real y solo se limpia borrando. Sin escrituras remotas: solo lectura y pruebas locales.
- Local: prebuild 492/492 y recepción 34/34. Con OC, Operaciones registra y confirma en un paso; el stock sube una vez y el reintento no duplica. Bodega registra pero no confirma.
- Nueva regla (DECISIONES 2026-12-16): todos reciben sin OC. Sonda PGlite: sin `20261214200000` confirman sin OC Admin Total, Admin, Gerencia y Finanzas; con ella, Admin queda bloqueado. Bodega no confirma en ningún caso. No conviene aplicar `20261214200000` tal como está.
- Pendiente: ajustar código y migración a la nueva regla, prueba autenticada en Preview con datos QA-ALEMSI reversibles y visto bueno de Alejandro. Entrega y Toma Física solo con pruebas locales; sin recorrido en pantalla.

## Operaciones recibe sola · 2026-12-14
- Codex aplicó en la base la versión d4ba175 de 20261214110000 (registrada como 20261214190240), sin el bloqueo sin OC. El bloqueo va aparte en 20261214200000_operaciones_sin_oc_no_carga_stock (sin aplicar); 20261214110000 vuelve a ser idéntica a lo aplicado.
- Revisión de Codex (14 dic): sin OC, Operaciones podía registrar con register_receipt_v2 y luego cotejar. Corregido: ambas confirmaciones rechazan a Operaciones si el documento no tiene OC (Gerencia, Finanzas y Admin Total siguen como en producción); la pantalla y la acción también. Prueba negativa agregada. Registrar sin OC sigue permitido a Operaciones (queda pendiente, sin stock), igual que hoy en producción.
- Rama `work/operaciones-autonoma` sobre producción `2a561da`. Operaciones (perfil Admin) confirma la recepción y el stock entra de inmediato a su nombre; Gerencia no aprueba, queda informada en la bitácora (rol, diferencia factura vs OC). Una recepción completa ya no exige mantener saldo. Migración `20261214110000_operaciones_confirma_recepcion` sin aplicar: amplía el cotejo a Admin y corrige el listado de Toma Física. Sin la migración, la factura se guarda y el stock queda pendiente con aviso. Pendiente: aprobación de Alejandro para aplicar la migración y prueba real desde Operaciones.

## Recepción en Production · 2026-12-10
- Base única y activación explícita con ref coincidente en Vercel. Aplicada `20261210022403_recepcion_parcial_perfiles_operativos`; cotejo por roles y reintentos verificados en QA-R01 con reversión. La lista blanca se aplica también en Production. [Detalle y evidencia](docs/recepcion-produccion-qa-r01.md).

## Tramo A · cierre V1 · 2026-12-10
- Base exclusiva compartida con Preview: `vxqxbjkttymgvyskzheu`. Rama integrada: `preview/control-entregas-20261203`. Aplicada `20261210014908_recepcion_multi_factura_tramo_a`. 4 recepciones y 4 movimientos (10 unidades) solo dentro de un ensayo reversible, sin cambios residuales. V2 y permisos preservados. Tramo B depende de la configuración y validación en Preview por Claude. [Evidencia y configuración](docs/recepcion-tramo-a-qa-r01.md).

## Recepciones parciales en una misma OC · 2026-12-10
- Candidato: Recepción permite mantener el saldo en la OC original al confirmar una factura parcial. Una factura de folio distinto puede recibir el resto sin duplicar stock; al completar las cantidades se cierra la OC. El cierre de faltantes existente se conserva si no se activa la opción. Migración sin aplicar. Pendiente: prueba autenticada desde Recepción con la base de QA habilitada.

## Recepción móvil · 2026-12-09
- JPG/PNG/WebP que superan el límite se preparan como JPEG antes de enviarlas; HEIC/HEIF solo se convierte si el navegador la puede leer. PDF se conserva sin modificar, hasta 4 MB. No cambia el guardado de inventario, el modelo de permisos ni la base. Pendiente: prueba física en iPhone/Android y guardado de una recepción en QA.

## RUT receptor en Recepción — 2026-12-09
- Una factura solo ingresa si su RUT receptor pertenece a un centro registrado. El servidor y la base validan el guardado con o sin OC. No divide bodega ni reclasifica históricos. Migración no aplicada en base compartida.

## Maestro de centros de negocio — 2026-12-09
- Maestro con titular por RUT y selector en Clientes; no modifica la ruta ni la propiedad tributaria de facturas. Conserva las etiquetas históricas hasta una asignación autorizada. Migración aditiva sin aplicar en base compartida.

## Regreso al inicio del módulo — 2026-12-09
- Pulsar de nuevo un botón del menú principal cierra el detalle local, limpia el contexto del enlace y vuelve al inicio del módulo. Recepción mantiene el retorno en un clic. Sin cambios en datos, roles ni producción.

## Indicador contextual — 2026-12-09
- Inicio cuenta levantamientos pendientes solo en campañas abiertas no directas. Oculta ese indicador y el gráfico si no hay trabajo pendiente. Una sola campaña abre su levantamiento directamente. Se retira solo el contador de correos de Inicio.

## Contadores disjuntos de Entregas — 2026-12-09
- Inicio separa las guías antes de salida de las que están en tránsito. Mismo criterio para indicadores y seguimiento agrupado; sin escrituras ni cambios de permisos.

## Sobrante de ruta — 2026-12-09
- Candidato: completar una guía con sobrante real de una parada anterior de la misma ruta, campaña y contrato. Límite de instalación vigente, sin nueva guía y sin cambiar stock de bodega. Origen y motivo solo en auditoría. Migración en revisión; no aplicada a la base compartida.

## Permiso de registro de entrega — 2026-12-09
- El perfil Gerencia puede registrar una guía de su propia ruta activa; no se cambia el rol de Luis ni se otorga acceso a rutas ajenas. La acción y el RPC deben desplegarse juntos. Migración sin aplicar a la base que usa producción. Pendiente: guardado autenticado y PDF con la migración activa en un entorno de prueba.

## Seguimiento de rutas — 2026-12-09
- Rama candidata `work/entregas-seguimiento-rutas` sobre `984750d`. Una ruta preparada entra en la pestaña En entrega con el estado visual Pendiente de salida y su responsable. El permiso para iniciarla no cambia. Preparación filtra sus comunas por el contexto seleccionado. Sin cambios de base ni producción.

## Cotejo y retorno de recepción — 2026-12-09
- Rama candidata `work/recepcion-cotejo-y-retorno` basada en `3eebe48`, conserva la separación de guía histórica y la consulta de campaña/sede. Bloquea la pantalla de faltantes mientras el documento sea incompatible, incompleto o ya registrado en el historial cargado. Recepción contra OC vuelve a pendientes; el botón Recepción reinicia su vista en un clic. No se modifican órdenes, inventario, ponderado ni producción.
- Pendiente: validar en sesión real; la restricción de una factura por OC y el histórico explícito de costos en Kardex no cambian en este paso.

## Conteo físico — 2026-11-30
- Log de Preview: `Indica el motivo del ajuste` cuando el motivo tiene menos de cinco caracteres; la interfaz solo comprobaba que no estuviera vacío. Se alinea validación y se retorna un resultado de error en español en vez de lanzar errores esperados al cliente.
- Se conserva cálculo de diferencia, movimiento y auditoría; entrada vacía no equivale a cero y se evita doble envío simultáneo desde la pantalla. Pruebas de regresión con Supabase simulado en `qa-inventory-master.mjs`; sin escrituras remotas ni cambios en Production. Validación autenticada y concurrencia entre sesiones no certificadas.

## Inicio escritorio compacto — 2026-11-28
- UI desktop (>=761 px): KPI con jerarquía compacta, sin CTA textual redundante; todas las tarjetas siguen siendo botones y mantienen aria-label de navegación.
- Accesos de trabajo en una línea con flecha discreta, altura mínima de 44 px y dos columnas; texto auxiliar disponible en el código pero no duplicado visualmente en escritorio.
- Gráfico de etapas con menores separaciones; estilos limitados a Inicio y viewport escritorio en `src/app/home-desktop-density.css`.
- Paleta ALEMSI y móvil preservados; no hay cambios de APIs, estados, base ni Production.



## QA de búsqueda de Despachos — 2026-11-28
- Función pura compartida `matchesDispatchSearch` aplicada a guías y sugerencias de preparación. Corrige el filtro de región/sector que antes no se aplicaba a sugerencias; la búsqueda incorpora direcciones y conserva el filtro cruzado de campaña, cliente, contrato e instalación.
- Pruebas unitarias de combinación de filtros, dirección y región integradas al prebuild de Preview.
- No se alteran datos, permisos ni Production. Verificación visual autenticada pendiente: el navegador conectado no está disponible desde esta sesión.



## Principio UX operativo: cero sobreanálisis — 2026-11-28
- Navegación directa por tarea; primero elegir Campaña o Cliente y luego mostrar refinamientos relacionados solo cuando se solicitan.
- Evitar repetir etapas y textos instructivos en tarjetas: se eliminó el bloque descriptivo duplicado situado debajo de las pestañas de Despachos.
- Conservar acciones contextualizadas y mensajes de proceso/éxito/error; controles táctiles >=44 px; no repetir menú con filtros adicionales.
- Las operaciones siguen las mismas funciones y permisos; las mejoras de todas las secciones se aplicarán por módulo y se comprobarán con pruebas funcionales.



## UX despachos: filtros progresivos en móvil y escritorio — 2026-11-28
- Eliminada la cuadrícula antigua de seis filtros también en escritorio; un solo buscador compartido comienza por Campaña o Cliente, con refinamientos contextuales expandibles.
- Tras escoger campaña/cliente se habilita Refinar búsqueda (cliente vinculado, contrato, instalación, sector y texto), contra las mismas propiedades `filters` usadas por los circuitos operativos.
- Cambiar entre Campaña/Cliente limpia filtros previamente ocultos para evitar resultados vacíos incoherentes; Limpiar reinicia filtros activos.
- Las etapas pasan a una barra horizontal desplazable en móvil; en escritorio mantienen distribución amplia. No se retiran funciones, totales, rutas, guías ni preparación.
- Bodega, permisos, backend, Production y datos Supabase no se alteran; pendiente QA visual autenticado.



## Corrección contador Levantamientos pendientes (2026-11-28)
- `campaign_installations` no tiene `id`; en `src/app/page.tsx` el helper `count` seleccionaba `id` y devolvía `null` ante un error SQL. Ahora usa `select('*', {count:'exact',head:true})` para contar filas sin exigir columna inexistente.
- Verificado con consulta SQL de solo lectura: cero filas `campaign_installations.status='Pendiente'` en el proyecto conectado. No se modificaron registros ni permisos.



## Documento de arquitectura económica
- El alcance implementado, arquitectura, estructura SQL, UI y límites conocidos están documentados en `docs/AC_MOTOR_ECONOMICO_ARQUITECTURA.md`; habilitación segura pendiente de base test aislada.


## Panel económico por campaña (2026-11-27)
- En el detalle de Campañas: presupuesto base 100% según cobertura, máximo teórico, carencia y compra requerida.
- Todo cálculo distingue contrato por instalación, no mezcla campañas multicontrato. El stock común no se reparte sin trazabilidad.
- Si faltan precios, meses o activación, se presenta ausencia y no se impide la operación.



## Facturas de proveedores · crédito/vencimientos
- Módulo opcional de factura proveedor `/api/ac/credits`, condiciones de pago, fecha de recepción SII, días de crédito, días de mora y pagos acreditados.
- Disponible como sección de Finanzas y junto a Control presupuestario; Inicio indica cantidad por vencer y vencidas.
- El SII no se consulta automáticamente: la fecha debe ingresarse con evidencia; la recepción normal no se bloquea por ausencia de información de crédito.
- Pagos reales no son simulados: se registran manualmente con referencia y fecha, bajo permisos de Finanzas/Admin.



## Configuración económica por contrato
- La ficha de contrato existente expone un panel opcional para perfiles autorizados. Permite valores fijos, curva variable por Excel, remanente, plantillas reutilizables, frecuencia y anticipación.
- API de lectura y actualización requiere sesión y rol; solo habilita control después de guardar meses. Desactivación no destruye histórico ni bloquea los circuitos de compra y entregas.
- La aplicación conserva sus formularios y datos existentes. No se aplicaron migraciones al proyecto conectado.



## Motor económico opcional — implementación inicial (2026-11-27)
- Nueva migración `20261127220000_ac_motor_economico_opcional.sql`: presupuesto mensual, plantillas, período por campaña/contrato, congelamiento de precios de guía y desglose de devengo, retornos acreditados, crédito de facturas, pagos y vistas invocadoras con RLS.
- Capa optativa por contrato `control_economico_activo=false` por defecto; no modifica operaciones activas ni migra datos.
- Endpoint `/api/ac/overview` restringido a roles financieros, que devuelve desactivado si falta la migración y no inventa presupuestos; widget de 4 KPI con tabla y detalle de guías en Inicio.
- El control toma como consumo las guías y no duplica el gasto al recibir facturas.
- El CPP congelado usa el valor `materials.current_net_price` disponible al crear la línea; puede carecer de evidencia de costo si se cambió manualmente. La capa requiere validación documental antes de ser confiable.
- Alertas de ciclo calculadas en lectura (no notificaciones autónomas ni fecha real de entrega).
- No se ejecutó migración contra Supabase compartido. Falta pruebas PostgreSQL aisladas y QA de navegador autenticado.



## Control presupuestario de materiales — 2026-11-27
- Vista dedicada `?vista=presupuesto` en Abastecimiento, visible a Admin Total, Gerencia y Admin. Filtra cliente, contrato y mes de documento.
- Fuente de gasto: línea neta de recepción confirmada `receipts.inventory_posted=true`, relacionada con línea de OC → línea de suministro → consolidado con `contract_id`. Incluye solo registros con trazabilidad contractual completa.
- Compras sin asignación contractual se reportan separadamente como `sin atribución`, nunca se distribuyen proporcionalmente.
- `contracts.net_budget` sigue siendo presupuesto de materiales configurado, sin periodicidad especificada. No se comparan automáticamente gastos mensuales con presupuesto anual/contractual ni se calcula saldo ficticio.
- Si falla cualquier consulta o hay más de 1000 registros por tabla, bloquea importes parciales e informa error.
- Solo lectura; permisos RLS y validación de rol; sin mutaciones de Supabase ni Production. Falta QA autenticado del circuito y auditoría contra documentos reales.



## Maestro de materiales desde Bodega — 2026-11-27
- Bodega incorpora vista «Maestro de materiales» y botón visible desde Inventario para perfiles autorizados (Admin Total, Gerencia, Admin).
- Reutiliza MaterialsCatalogModule sin duplicación: productos, familia, unidad, presentación, proveedores, valores netos y CSV.
- Carga datos en `?vista=maestro` de forma independiente y conserva existencias, reservas, conteos y Kardex.
- La navegación está restringida por rol; las operaciones de escritura siguen sujetas a autorizaciones del servidor.
- No se modifican Production, Supabase ni reglas de stock; falta QA de navegador autenticado.



## Redacción profesional de despachos — 2026-11-26
- Eliminada la secuencia instructiva extensa del encabezado.
- Textos de etapas y ayudas más breves y operativos, sin renombrar estados internos ni modificar botones y sus eventos.
- Las validaciones funcionales y alertas de errores se preservan.
- Sin cambios de datos, Production ni Supabase.


## Simplificación móvil operativa — 2026-11-26
- Vista móvil independiente <=760 px: cuatro KPI, guías conformes e incidencias, presupuesto neto de materiales y accesos directos a nueve vistas.
- Análisis completo disponible mediante expandir; no se eliminan gráficos, desglose de entregas ni presupuesto detallado.
- Barra inferior fija con Inicio, Necesidades, Recepción y Entregas; el menú original conserva Planificación, Bodega y Administración.
- Se conservan los mismos módulos, permisos, estados, acciones, rutas y datos que en escritorio; CSS móvil en archivo independiente.
- QA de navegador autenticado en 320/360 px pendiente; build no prueba interacción real.


## Seguimiento de entregas y presupuesto neto de materiales — 2026-11-26
- La medición económica del producto es **solo presupuesto de materiales**: `contracts.net_budget`. No representa el monto mensual/anual del servicio ni se multiplica por períodos sin una periodicidad contractual registrada.
- Inicio incorpora guías agrupadas por cliente, campaña o mes del movimiento, desglosadas en entregas conformes, en proceso e incidencias. Si hay más de 1.000 movimientos, informa el límite de los más recientes.
- Se muestran presupuestos netos configurados por contrato y sumatoria sin IVA; NO se inventa presupuesto utilizado/saldo cuando no existe vinculación valorizada y auditada.
- Los cálculos son de lectura para el perfil autenticado, sin mutaciones de Supabase, reglas de negocio ni Production. Pendiente validación visual móvil y prueba autenticada en Preview.


## Panel Inicio — 2026-11-25
- Corrección de tipo estricto: resumen acepta `null` para diferenciar fallos de lectura de cero confirmado; detectado por el primer build de Preview.
- Nuevo cockpit operacional con 6 KPI de proceso, gráfico comparativo de barras, 6 accesos y 3 métricas de maestros activos. No se calculan ni inventan datos de demo: conteos Supabase reales de la sesión.
- Una consulta de conteo fallida retorna `null` y se visualiza «—» con aviso; cero solo cuando el servidor confirma cero.
- Guías en proceso cuentan cinco estados operativos, no solo «Pendiente». Los gráficos aclaran que las escalas son relativas y no porcentajes de conversión.
- Estilos independientes `operations-dashboard.css` responsive; sin cambios de Production ni escrituras en Supabase.
- Pendiente QA de navegador: 320/360/desktop, lectura por rol y accesos navegables. Build no prueba la base de datos real.


## Revisión CRO + Stitch — 2026-11-25
- Rama aislada: `fix/qa-cro-ui-stitch-20261125` desde Preview `21f0da2`. Production y Supabase sin cambios.
- Auditoría estática de contrato UX en `tests/qa-ux-contract.mjs`: selección y confirmación por tanda multicliente, metadatos de guías, formato de OC en móvil/impresión y objetivos táctiles. Integrada a `prebuild` como `test:ux`.
- `operational-compact.css`: tamaño táctil mínimo de 44 px en pestañas, acciones de preparación y selección para pantallas pequeñas y dispositivos táctiles, sin alterar la identidad corporativa.
- Pendiente de comprobar en Preview: flujos reales autenticados de tanda/guías, OCR/documento leído, 320/360 px, teclado/foco y Core Web Vitals; pasar el build no los acredita.

<!-- Este archivo se actualiza en el MISMO commit que el cambio. Si el código avanzó y este archivo no, el commit está incompleto. -->

## Estado actual — 2026-11-17

### Continuación de ejecución: recepción V2

- Base local de este incremento: `7ebcc26ebd285639e54474c8c7f10efb37dc9346`.
  Restauración: `backup/alemsi-continuacion-20261117`; árbol inicialmente limpio.
- Las tres acciones de recepción comparten validación de documentos y cantidades.
  Finanzas sin OC ahora comprueba proveedor/materiales activos y duplicados previos.
  Contra OC se conserva recepción parcial aunque su neto físico difiera de la factura.
- Migración `20261118011206_receipt_integrity_v2.sql`, generada con CLI local, implementa
  identidad por RUT emisor/tipo/folio, un documento por OC, un movimiento por línea,
  registro/cotejo transaccional, reintentos idénticos y bloqueo de ediciones confirmadas.
- Las acciones existentes invocan las RPC únicamente con `ALEMSI_RECEIPT_V2=1`.
  Por defecto se mantiene el circuito anterior. El piloto rechaza `VERCEL_ENV=production`.
  Un error de RPC nunca deriva al circuito antiguo. Migración sin aplicar remotamente.
- PostgreSQL en memoria (PGlite) ejecuta la migración con fixture mínimo de columnas/RLS
  inspeccionados. Pruebas de registro/cotejo, RUT equivalente, reintento, cambio de contenido,
  reversión por fallos de líneas/auditoría, stock prematuro, roles y recepción parcial.
  No sustituye réplica completa, Auth real, concurrencia multi-conexión ni prueba móvil/OCR.
- Validación final: 68 pruebas aprobadas (30 circuitos, 15 importación, 9 calendario,
  14 recepción incluyendo el contenedor SQL), TypeScript sin errores y compilación final
  de Next.js con código 0. Primer build restringido detenido por bloqueo del entorno;
  repetición con procesos habilitados completada. No hay script lint separado.
- Vercel: el último despliegue de esta rama es Preview; Production corresponde a `main`.
  Se comprobó que no existe variable `ALEMSI_RECEIPT_V2` global ni override observado;
  subir el código no activa el piloto ni aplica la migración.
- Usuario indicó que la base actual contiene datos ficticios. Se usó para SELECT de esquema
  y políticas. Al estar conectada también a Production, no se cambió su estructura ni datos.
- Próximo paso: aplicar el piloto en un destino que no cambie Production, revisar todas las
  políticas/triggers remotos y probar pantalla → servidor → RPC con sesiones reales.
  Pagos/rendiciones, cuentas por pagar, calendario conectado, flota ampliada y gastos siguen
  pendientes; este incremento no los declara implementados.

### Antecedentes del incremento anterior

- Repositorio solicitado: `ale973cl/alemsi.materiales`.
- Rama local: `feat/alemsi-motor-integral`; base `e51916f9658d71bbd3d0663871b83b5c62fcc201`.
- Respaldo Git local: `backup/alemsi-motor-integral-20261117` al SHA de partida.
- Auditoría dirigida y contrato modular: `docs/ESTRUCTURA_TECNICA_V2.md`.
- Implementado localmente: motor puro `central-calendar.ts`, adaptador `fleet-calendar.ts`,
  nueve pruebas de calendario y comando `test:calendar` incorporado a `prebuild`.
  No hay integración a pantalla/API/DB ni alertas persistidas.
- Verificado: 30 pruebas de circuitos y 15 de importación existentes; 9 nuevas de calendario;
  `npx tsc --noEmit` y `npm run build` terminaron con código 0. Build con avisos
  previos de CSS y detección de raíz superior por múltiples lockfiles, sin cambio de configuración.
- Supabase: solo lectura de esquema, columnas, índices, políticas, triggers y dos conteos
  agregados de duplicados (ambos cero); no se escribieron datos ni se aplicaron migraciones.
- Bloqueo conectado: Preview y Production comparten `vxqxbjkttymgvyskzheu` por la misma
  variable de URL. Sin override de rama observado. Pendiente decisión del usuario sobre
  base aislada; `ajwmnxqqgrwudhjzoxzz` no tiene tablas públicas y no se modificó.
- Pendientes: documento único transaccional, recepción atómica/idempotente, cuentas por
  pagar y abonos, acreditación de rendiciones, calendario conectado, flota/grúa/siniestros,
  gastos e informes integrados. Las tablas remotas de extensiones no están reproducidas
  por migraciones de este clon. Ver matriz y criterios de aceptación en el documento técnico.
- No se desplegó este incremento ni se modificó Production. No se certifican circuitos
  completos, concurrencia, rollback real, permisos conectados ni interfaz móvil.

## Estado histórico anterior (no representa esta rama)
- **Rama activa:** `fix/login-correo-o-perfil`
- **Último commit:** `HEAD` — `fix: unificar acceso dinámico por correo o perfil`.
- **Preview desplegado:** pendiente de Vercel.
- **Fecha de última actualización:** 2026-09-17

## Última tarea completada
- **Qué se hizo:** Se reemplazó el alias Gerencia dependiente de una variable de entorno por resolución dinámica de los 7 roles oficiales: Admin Total, Gerencia, Admin, Finanzas, Operaciones, Bodega y Supervisora. El servidor consulta `user_profiles` con la clave privada ya existente, considera solo usuarios activos y usa el correo real para autenticar con Supabase Auth. El alias funciona únicamente cuando hay exactamente un usuario activo en el rol; si hay más de uno, exige correo individual para preservar trazabilidad. El acceso directo por correo se mantiene sin cambios.
- **Archivos tocados:** `src/app/login/actions.ts`, `src/app/login/page.tsx`, `STATE.md`.
- **Cómo se probó:** revisión estructural: no hay correos hardcodeados ni variables por usuario; la clave privada permanece solo en servidor; el flujo final continúa usando `signInWithPassword` de Supabase Auth. Prueba funcional en Preview pendiente.
- **Build y tsc:** pendientes del deployment/CI de esta rama.

## Siguiente paso
- Desplegar Preview y probar: correo normal; alias de un rol con un único usuario activo; contraseña incorrecta; rol inexistente; y comportamiento de un rol con más de un usuario activo. Validar además la vista previa compartida como `ALEMSI Materiales`. Solo después promover los cambios validados a Production.

## Pendientes conocidos
- [ ] Validar LOGIN-01 dinámico en Preview antes de Production.
- [ ] Validar en WhatsApp que el enlace desplegado muestre `ALEMSI Materiales` y no `Demo editable`; WhatsApp puede conservar caché de enlaces anteriores.
- [ ] Corregir el generador de links de conteo para usar el dominio estable de Production y no el hostname temporal del deployment.
- [ ] Revisar `PDI Angol · Cuartel 2`: el token público abre correctamente pero no encuentra materiales autorizados; comprobar primero el perfil de materiales de la instalación.
- [ ] Revisar Finanzas por perfil: navegación compacta, resumen/prefiltros dinámicos, facturas/pagos y OC comprometidas sin inventar estados financieros inexistentes.
- [ ] Verificar si el sistema permite hoy crear una guía de despacho excepcional para una instalación que ya tiene campaña abierta, sin pasar por el flujo de campaña.
- [ ] Resolver/confirmar alcance operativo del rol `Operaciones`: navegación muestra Levantamientos y Abastecimiento/OC, pero `saveSurveyWithTrace` y `createPurchaseOrderFromConsolidated` no incluyen `Operaciones` entre los roles autorizados.
- [ ] Confirmar alerta explícita de los cuatro estados presupuestarios en Abastecimiento → OC; presupuesto alerta y nunca bloquea.
- [ ] Revalidar despacho completo manualmente, especialmente entrega parcial → pendiente → guía con cantidades realmente entregadas, firma/recepción y comportamiento móvil.

## Circuitos que deben seguir funcionando
1. **Campaña:** crear campaña → instalación en campaña `Abierta` queda bloqueada para otra → cierre libera instalación.
2. **Levantamiento:** `carencia = máximo autorizado − remanente`, limitada a cero; no permitir necesidad superior a carencia.
3. **Abastecimiento → OC:** cantidad no supera saldo pendiente; presupuesto excedido ALERTA pero NO bloquea.
4. **Recepción:** recibir contra OC → diferencias → cotejo financiero → movimientos positivos de inventario.
5. **Despacho:** preparar → tránsito → entrega → parcial genera saldo/complementaria → guía refleja entregado.
6. **Respaldos:** solo Admin Total; ZIP CSV/JSON mediante claves seguras de servidor.
7. **Roles y navegación:** 7 roles oficiales; cada uno ve solo sus módulos autorizados.
8. **Login:** correo funciona siempre; alias de rol se resuelve dinámicamente solo con exactamente un usuario activo y nunca sustituye Supabase Auth.
9. **Enlaces compartidos:** metadata público identifica el sistema como `ALEMSI Materiales`, ERP de gestión de materiales y abastecimiento; no debe presentarse como demo.

## Simulación de configuración desde guía — 2026-11-30
- Integrada en la matriz por instalación, con OCR Gemini explícitamente desactivado (`GUIDE_OCR_ENABLED=false`). JSON de salida OCR simulado o fixture basado en catálogo, sin llamadas de red ni escrituras. Reconoce meses inclusivos, bloquea rangos ambiguos y coincidencias no exactas, conserva cantidades originales y calcula promedios y netos con precios vigentes.
- No guarda máximos ni histórico ni modifica inventario. La futura conexión OCR real y persistencia aprobada requieren pruebas autenticadas en base aislada y control de folios. No se aplica ninguna migración.

## Unidades comerciales cerradas — 2026-12-01
- Regla conservadora: productos se compran, cuentan, reciben y despachan en unidades comerciales enteras; servicios y promedios de planificación mantienen su lógica. No se reescala stock ni se deduce automáticamente el contenido de envases. La preparación limita a unidades completas y mantiene necesidades fraccionarias pendientes de revisión. Se bloquea ajuste ordinario de Kardex con saldo histórico fraccionario.
- Validaciones de aplicación; faltan restricciones SQL para RPC directas, auditoría de unidades de fichas existentes, conversiones documentales y distribución discreta de períodos. No aplicar migraciones o modificar datos reales sin autorización.

## Circuito de prueba de papelería y guías masivas — 2026-12-01
- Motor puro de conversión de papelería, con factor explícito, unidad por instalación, distribución física entera, stock y comparación económica. No cambia unidades existentes ni las RPC operativas. Simulador de matriz acepta hasta 100 guías JSON, detecta conflictos, permite elegir equivalencias y presupuestos de prueba y descargar propuesta conciliada. No consume Gemini ni guarda en base real.
- Pendiente: persistencia transaccional, migración conciliada de stock/precios, integración de conversiones con cada RPC y finanzas reales, guardado de máximos y prueba autenticada. Base activa sin tablas AC mensuales; segundo proyecto inactivo. No se aplica ninguna migración.

- Añadida consulta de entregas efectivas por instalación y período en Control económico existente, solo lectura, precios vigentes referenciales y confirmación explícita del período de la asignación. No activa el motor AC ni bloquea entregas por presupuesto; no guarda presupuestos nuevos.

- Guardado masivo piloto: RPC transaccional en supabase/setup/guide-batch-profile-pilot.sql (no aplicada), reutiliza perfil existente, evidencia de folios, idempotencia, rollback y configuración QA en base_data. Acción bloqueada salvo Preview con ref aislado explícito distinto del proyecto activo; las cantidades se conservan en la unidad comercial antigua y los ajustes de rollos son metadata QA no operativa. Prueba PGlite con doble de la RPC de perfiles. Sin migración ni escrituras reales.

## Fuente única de existencias y disponibilidad de guía — 2026-12-01
- Consolidado, sugerencias, creación de guía e inventario comparten inventoryBalance del motor existente de cobertura; Kardex es fuente de stock, reservas solo antes de salida y créditos antiguos sin regularización excluidos. No se cuenta dos veces lo que está en tránsito. Consultas incompletas se bloquean. Documento de reparto no se emite hasta evidencia de preparación de ruta; consolidado sigue disponible. No modifica base ni precios históricos.
- Auditoría: 76 instalaciones activas sin asignación presupuestaria, una guía parcial con crédito anticipado; 3 entregas con receptor, firma y responsable. Quedan pendientes cuenta financiera inmutable por entrega, origen lote/recepción y bloqueo presupuestario, validación SQL transaccional y prueba autenticada completa.

- Corregida colisión de variable en compilación de despacho. Validaciones de perfil y estructura rechazan cantidades/presupuestos inválidos, contratos e instalaciones ajenos o inactivos; matriz y perfil usan el mismo criterio de cobertura. No altera datos existentes. Aún falta unificar validación presupuestaria transaccional, límites por período y pruebas E2E móviles. Auditoría: 5 contratos activos, 3 sin presupuesto positivo, 0 límites explícitos activos y 0 asignaciones presupuestarias por instalación.

## Flujo único campaña → abastecimiento → recepción
- Primera decisión obligatoria en UI: con o sin levantamiento; ambas modalidades utilizan el mismo plan mensual, necesidades confirmadas y consolidado. Después se indica nombre, cobertura y selección de instalaciones. No se duplica el motor.
- Abastecimiento: necesidad menos cobertura previa, stock libre y OC pendientes de ingreso. Proveedor primario activo (supplier_materials.priority=1) preseleccionado por material, modificable; si no existe o es ambiguo, exige selección. Una OC por proveedor en cada tanda seleccionada; no se modifican preferencias del maestro por cambiar una OC. Corregida reserva duplicada y referencia PRE_OUTPUT residual que impedía compilar.
- Recepción: mantener manual y OCR como entradas separadas hacia la misma validación transaccional. Factura requiere vinculación al maestro o creación explícita antes de ingresar stock; pendiente alta desde línea adicional OCR no catalogada, prueba autenticada y circuito completo. No se cambian datos ni esquema de producción.

## Consistencia visual transversal — 2026-12-01
- Reutilizado DispatchContextSearch en creación/listado de campañas, consolidado de preparación, abastecimiento, inventario, proveedores y clientes. Búsqueda por etiquetas y texto sobre registros existentes. Preparación muestra lista paginada y detalle desplegable por material en móvil, matriz en escritorio. Capa responsive final compartida corrige anchos de formularios, controles y acciones; se conserva navegación, datos y circuitos. Pendiente validación visual autenticada real y homogeneizar restantes buscadores específicos de recepción/finanzas/matriz contractual.

- Extendido buscador compartido a recepción por OC, historial de documentos, expedientes financieros, configuración contractual y levantamientos. Búsqueda específica de instalación dentro de la matriz se mantiene como control de navegación plegable, no como segundo filtro visible. Mensajes de campaña sustituyen UUID por nombre de instalación. CSS común para formularios y listas adicionales. No se modifica lógica financiera/operativa ni datos.

## Limpieza de textos operativos
- Inicio conserva indicadores, accesos, presupuestos y alertas de datos reales; se acortan encabezados y etiquetas. El resumen económico opcional no muestra una tarjeta vacía con avisos de habilitación o carga. Se retiran instrucciones redundantes de campañas y levantamientos, conservando instrucciones que cambian decisiones en ayuda plegable. No se alteran reglas, datos ni permisos.

## Inducción y limpieza — 2026-12-01
- Guía por módulo en primera visita por cuenta/navegador, cierre marca módulo visto, desactivación global local y reapertura manual. No usa IP ni Supabase. Si se limpia el navegador puede reaparecer. Incluye terreno. Clientes: acciones en una fila, tarjetas y estados compactos. Se trasladan instrucciones de configuración, campañas, recepción, compras, proveedores, usuarios y preparación a la inducción. Se conservan mensajes de estado, requisitos de archivo y advertencias de confirmación. Pendiente validación visual autenticada.

- Inducción contextual convertida a recorrido con spotlight y globo adyacente al control real. Desplazamiento automático, observación de subpantallas (campaña, recepción, preparación y terreno), avance y cierre local. No ejecuta acciones automáticamente; controles de confirmación quedan cubiertos durante el paso. Preferencia global de desactivación previa se conserva. No se cambian datos ni motores. Validación visual autenticada pendiente.

- Inducción pedagógica v2: Inicio interpreta individualmente indicadores reales, sus valores actuales, seguimiento de entrega y presupuesto configurado (sin confundirlo con consumo), base operacional y transición explícita a Planificación. Los gráficos móviles se despliegan temporalmente durante la guía. Campañas explica estados, búsqueda, nueva campaña, modalidad y cobertura. La guía abre pantallas mediante navegación autorizada o un evento local de apertura del formulario, sin crear campañas ni registrar movimientos. Se respeta desactivación local previa; las visitas de la versión nueva se distinguen de la anterior. Pendiente prueba visual autenticada.

## Matriz contractual: alcance y digitación continua — 2026-12-02
- Enter avanza entre máximos, páginas y guarda antes de pasar a la siguiente instalación; también funciona en edición individual. Un material general nuevo se registra en el perfil contractual con máximo cero, aun sin cantidades; la excepción local no se propaga. Se conservan máximos existentes y exclusiones. El primer ajuste requiere auditoría de configuración, modificaciones de máximos positivos o históricos conservan motivo explícito. Sin cambios de esquema ni datos reales. Persistencia usa RPC existente, no atómica para todo el lote; errores parciales bloquean avance en matriz. Prueba autenticada pendiente.

## Toma física de bodega
- Tarea asignada por Gerencia, aviso en Inicio, captura masiva con teclado numérico, borrador y revisión, clave dinámica por toma, valorización neta con precio al activar. Único saldo: inventory_movements. El expediente guarda evidencia, no otro motor. Kardex por producto muestra documentos y cliente vinculados. SQL preparado en setup, NO aplicado a base compartida; pruebas aisladas pendientes. Conteo de unidades comerciales completas; saldos fraccionarios requieren conciliación. No crea bases nuevas.

- Toma: encontrado físicamente incluye productos dañados/vencidos; utilizable = encontrado menos merma física. Faltante y sobrante comparan encontrado con saldo Kardex. Movimientos separados por causa conservan pérdida bruta aunque exista sobrante compensatorio. Informe complementario de la toma con todos los productos, costo neto congelado al activar, cantidades y diferencias; no se crea módulo financiero paralelo. Sin aplicar SQL a datos reales.

- QA matriz: comprobación de solo lectura de Fiscalía: plumero máximo 2 únicamente en Fiscalía Regional, sin fila general. Se ocultan excepciones locales en otras instalaciones, selección de sede explícita y guardada, catálogo visible desde búsqueda vacía, Enter con referencia en la pantalla correcta, historial plegable y encabezado cliente compacto. Contrato con una sola sede usa la misma matriz para no heredar cantidades positivas a futuras sedes. Control económico no disponible oculto. Sin cambios a datos reales.

- Autocompletado de matriz limitado a materiales visibles en la sede; contador por sede. Conciliación de entregas conservada como consulta plegable independiente de la habilitación del control económico opcional.

## Integridad despacho extraordinario y cierre — 2026-12-02
- Guardas de servidor: despacho manual fuera de campaña por máximo local y mes Chile, reservas y entregas del período, presupuesto mensual global y asignación local si existe, stock Kardex libre. Si existe campaña abierta, usar requerimiento confirmado (no guía extraordinaria paralela). Cierre normal y forzado verifican necesidades efectivamente entregadas y guías físicamente cerradas. Retorno a bodega no resuelve necesidad. Mensajes concretos en UI. Costos actuales referenciales, sin precio histórico en líneas. Pendiente blindaje transaccional SQL compartido y prueba autenticada; no se alteran registros históricos ni Production.

- Parche de defensa transaccional en supabase/setup/dispatch-campaign-integrity.sql: trigger de líneas manuales, revocación de creación directa, trigger de cierre. NO aplicado a base compartida; requiere validar permisos, rutas y concurrencia antes de activación. El retorno físico no equivale a una resolución autorizada de la necesidad. No existe aún mecanismo de renuncia de demanda positiva por Gerencia, por seguridad se mantiene bloqueo hasta cubrirla.

## Historial por cliente e instalación — 2026-12-08
- Candidato en `work/clientes-historial-entregas`, base `19a511e`. Campañas ya no muestra el bloque fijo de Galvarino. La ficha del contrato muestra sus guías y referencias históricas dentro de una única fila por sede.
- La guía 392 se conserva como respaldo. No se cambiaron cantidades, saldos, datos del maestro ni campañas. Validación autenticada del Preview pendiente.
- Planificación separa Abiertas y Cerradas, mantiene Matriz de materiales aparte y muestra Levantamientos únicamente dentro de las campañas abiertas que lo requieren.
- Candidato Abastecimiento: necesidades visibles con compra pendiente cero; muestra borradores, OC emitidas por recibir y stock a partir del saldo. QA-R01 tiene 2 borradores y 0 recepciones verificados. El Preview requiere validación autenticada.
- Candidato `work/abastecimiento-alcance-necesidades`: Planificación enlaza explícitamente a toda la campaña; el paso desde una sede consulta únicamente su requerimiento confirmado. La consulta por sede no cambia saldos ni permite emitir OC. Pendiente recorrido autenticado en Preview.
