# ALEMSI · versión simplificada (rama independiente)
Fecha: 2026-11-28

## Acceso
- Ruta protegida: `/simple`, desplegada solamente en Preview de la rama `feat/alemsi-matriz-simple-20261128`.
- Production y la UI antigua permanecen sin cambios.
- Una sola matriz editable por contrato; resumen neto mensual, proyección 1–4 meses y total por instalación.
- Reutiliza `loadContractMaterialMatrix`, `saveContractMatrixQuantities`, `createDispatchV1`, catálogo de precios, modelo de contratos y servicio de documentos `/api/reports/deliveries-zip`.
- Histórico existente de guías por instalación y campaña, sin eliminar campañas o levantamientos.
- Exporta CSV compatible con Excel/Drive; no promete integración bidireccional con Google Sheets.

## Protección de datos compartidos
- **Guardado y creación de guías bloqueados por defecto**. Solo se habilitan con `ALEMSI_SIMPLE_TEST_DB=true` en entorno no Production **y** tras conectar una base de pruebas aislada. No establecer esta variable sobre el Supabase compartido.
- La UI permite simular cantidades y descargar Excel sin escribir en Supabase.
- Sin datos falsos insertados, migraciones aplicadas ni cambios en Production.

## Pendientes antes de habilitar escrituras
- Base Supabase aislada con migraciones y datos ficticios; prueba del flujo completo autenticado móvil/escritorio.
- Validar RPC de guías manuales, stocks y reintentos para evitar duplicados bajo concurrencia.
- Autorizaciones gerenciales específicas para excedentes, con código de un uso y auditoría; hoy se bloquea guía con excedente.
- Congelar costo histórico real y distinguir asignado/comprometido/entregado; la vista actual calcula asignación configurada y **no la presenta como consumo efectivo**.
- Sincronización optativa con Google Drive, PDF económico integral y reconstrucción histórica: aún pendientes.
