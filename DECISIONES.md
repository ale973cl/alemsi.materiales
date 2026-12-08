# Decisiones — ALEMSI Materiales

- 2026-12-08: Campañas conserva solo el trabajo operativo. Los documentos históricos pertenecen a la ficha del cliente, agrupados por instalación y período. Pueden existir sin campaña y no se incorporan al inventario ni al saldo operativo. Una campaña compartida conserva su identificador y, vista desde un cliente, solo se muestran sus instalaciones. Usar una sola fila por ID de instalación.
- 2026-12-08: Planificación separa Campañas abiertas/cerradas de Matriz de materiales. Levantamientos solo se ofrece dentro de las campañas abiertas que requieren conteo; el camino directo conserva el requerimiento por instalación sin formulario de conteo.
- 2026-12-08: Abastecimiento conserva las necesidades aunque la compra pendiente sea cero. Una OC en borrador no se muestra como enviada; se distingue de una OC por recibir, del stock disponible y de la cobertura por guías.
- 2026-12-08: Desde una instalación, Ver necesidades conserva la campaña y la instalación. La consulta individual no prorratea stock ni órdenes compartidas. La compra masiva usa un acceso explícito a toda la campaña y el cálculo consolidado existente.
