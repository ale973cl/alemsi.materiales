# ALEMSI — Checklist de aceptación de acuerdos 21–22 de diciembre

Una sola base y motor; sin funciones no solicitadas. No equivale una prueba local a una prueba autenticada en producción.

## Ficha administrativa y materiales
- [ ] Cliente existente y nuevo: razón social/RUT, empresa adjudicada, código de licitación; región, ciudad, comuna, dirección, teléfono y correo central; fechas de contrato.
- [ ] ITO titular y segundo opcional; responsable independiente por instalación, consultable en «Responsables y oficinas».
- [ ] Directorio al final del menú; misma fuente cliente/contrato/instalación; extracción con faltantes identificados, actualización en terreno.
- [ ] Editar materiales sin ficha central fija; ruta de navegación compacta; menú coherente entre perfiles.
- [ ] Único máximo mensual; editable en línea. Modificar dato existente exige motivo; consultar auditoría con valores anterior/nuevo, fecha y responsable.
- [ ] Costo sede, acumulado guardado, autorizado, proyección y saldo en tiempo real; saldo excedido rojo. No repartir cupo por oficina ni pedir confirmación redundante.
- [ ] Consultar entregas: enlace a guía original y estado; pantalla separada sin duplicar ficha.
- [ ] Sin simulador/JSON de prueba ni datos internos en interfaz o guía del cliente.

## Operación
- [ ] Necesidades: cerradas y abastecidas sin saldo no aparecen; acceso directo no permite comprar una campaña cerrada.
- [ ] Recepción: Gemini concilia y deja solo diferencias editables; manual calcula neto/IVA/total, referencia OC opcional donde corresponda.
- [ ] Preparación: listar campañas disponibles, abrir una, consolidar/imprimir, confirmar preparación, ofrecer generar todas sus guías; sede incompleta queda pendiente.
- [ ] Entrega: guía por sede, ruta no obligatoria, firma digital opcional al recibir; inventario descontado exactamente una vez.
- [ ] Extraordinario: pantalla completa, cliente/contrato/sede, catálogo activo completo, solicitante y motivo, Gerencia autoriza; solo después se prepara y emite. Rechazo y falta stock no provocan salida.
- [ ] Campaña cerrada cuando todas las entregas confirmadas y faltantes, OC y diferencias resueltos; conserva el histórico y libera la sede.
- [ ] Facturas: fecha de emisión, vencimiento, días restantes, alerta vencida; registro de pago/abono con fecha y saldo (validar tablas de pagos, no inferir deuda).

## Perfiles
- [ ] Admin Total: todas las funciones, soporte y control de servicio.
- [ ] Gerencia: funciones operativas, autorizar y gestionar perfiles/correos; sin privilegios técnicos reservados.
- [ ] Operaciones: circuito operativo; Supervisora: consultas, entregas/guías y contactos de sus instalaciones, no maestros; Finanzas: costos y facturas/pagos.
- [ ] Configurar perfil libre con permisos seleccionables por función y acción; comprobar UI, servidor y RLS, no solo ocultamiento de botones.

## Puerta de salida
- [ ] Validar prebuild, TypeScript y build antes de publicar.
- [ ] Validar base compartida para migraciones del circuito y pagos. No aplicar borradores RBAC como si fueran permisos activos.
- [ ] Probar con los perfiles correspondientes y una campaña de ejemplo autorizada; registrar stock, guía, recepción y cierre.
- [ ] Publicar una versión en dominio normal; verificar commit y URL. No considerar cerrados los acuerdos pendientes.
