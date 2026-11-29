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

## Dos circuitos de planificación opcional

1. Campaña: opcional. Si se selecciona, solo se incluyen instalaciones del contrato vinculadas a la campaña.
2. Con levantamiento: se requieren registros confirmados para todas las instalaciones seleccionadas; se toma la carencia `survey_lines.shortage_qty`.
3. Sin levantamiento: la necesidad se obtiene de las cantidades de la matriz contractual, sin inventar conteos físicos.
4. Ambos calculan el mismo consolidado y comparan contra inventario disponible neto de reservas a través del API de inventario existente.
5. El módulo es **evaluación de solo lectura**; no guarda campañas ni emite guías hasta tener entorno aislado con pruebas funcionales.

## UX operacional (iteración 2026-11-28)
- Buscador autocompletable con etiquetas removibles para clientes, contratos, instalaciones, campañas y materiales; búsqueda sin tildes, más RUT/código cuando están disponibles.
- Las instalaciones seleccionadas controlan columnas visibles en matriz, entregas visibles en histórico y sitios considerados en planificación. El presupuesto del encabezado sigue siendo **el total global del contrato** y el subtotal al pie de matriz corresponde a las instalaciones filtradas.
- Las campañas existentes tienen etiquetas únicas; sin campaña se utiliza el camino de entrega directa. La selección se conserva al alternar pestañas dentro de un mismo contrato.
- La valorización del contrato usa precios netos actuales del maestro; la historia documental NO tiene necesariamente costo unitario congelado en dispatch_lines, por lo que no se deben interpretar esos importes actuales como gasto histórico real.
- Guardado y creación de guías siguen bloqueados por defecto ante Supabase compartido hasta configurar base aislada.
