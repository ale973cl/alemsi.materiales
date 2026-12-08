# Bitácora — ALEMSI Materiales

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
