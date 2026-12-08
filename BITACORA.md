# Bitácora — ALEMSI Materiales

## 2026-12-08 · Arauco · work/clientes-historial-entregas
- Objetivo: separar la guía histórica de la operación de Campañas.
- Hecho: el historial del contrato distingue guías operativas por campaña y referencias históricas. La guía 392 se enlaza solo desde Galvarino en el período documentado. Sin escrituras a la base.
- Archivos: InstallationDeliveryReconciliation, ClientInstallationsModule, CampaignsModule, installation-delivery-report-actions, client-delivery-history y qa-installation-delivery.
- Probado: recorrido lógico con sedes de dos clientes en una misma campaña, deduplicación, guía sin campaña y referencia histórica. Falta prueba autenticada en Preview.
- Nota para Claude: reutilizar el filtro por ID de instalación y no cargar historial en Campañas.
