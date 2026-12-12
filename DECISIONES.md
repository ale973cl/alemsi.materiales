# Decisiones — ALEMSI Materiales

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
- 2026-12-10: El respaldo firmado muestra lo entregado, incluso cero. El envío real requiere PDF válido y archivo persistido; si SMTP pudo aceptar sin confirmación, requiere revisión antes de reintentar. Los costos nuevos quedan congelados; los históricos sin respaldo no se valorizan con el maestro actual. QA no envía a clientes.

- 2026-12-10: Administración usa una ficha de cliente y contrato con acciones diferenciadas y presupuesto mensual junto al nombre. La periodicidad se configura directamente por instalación junto a sus máximos; no se introduce una periodicidad global por contrato.

## 2026-12-10 · Ficha de instalación sin navegación duplicada
- En la ficha individual no se navega a otras sedes, ni con botones ni con el teclado. Los controles de búsqueda y avance por sede pertenecen a la matriz de contrato. No se cambia el selector de materiales ni el modelo de presupuesto.

## 2026-12-10 · Etapas y comunas de Entregas en móvil (piloto)
- Reemplaza la barra de etapas desplazable de 2026-11-28: en móvil las etapas no se esconden en carrusel; se muestran todas, en orden fijo y en dos columnas. Las comunas se eligen desde un filtro compacto que usa las mismas etiquetas que el buscador; tablet y escritorio conservan los botones. Las acciones sobre la lista no van dentro de la caja de filtros. Piloto limitado a Entregas; no se extiende a otros módulos hasta revisarlo.

## 2026-12-11 · Custodia del vehículo
- El sobrante reutilizable es solo lo declarado y constatado por línea al firmar; un pendiente de guía ya no se infiere como existencia en el vehículo (reemplaza la inferencia del 2026-12-09). Usarlo en otra sede consume la custodia y no reduce el pendiente de la sede origen. El pendiente baja solo si la sede declara no requerirlo. Cerrar la ruta no mueve stock; el retorno a bodega es un registro explícito. Con custodia declarada, la regularización existente no suma ni reasigna.
