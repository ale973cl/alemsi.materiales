# Entregas: custodia del vehículo — contrato de aceptación

Base: 78bd8c0745cbb1fd9ae9bac562dc8e301b0922c1. No hay cambios operativos aplicados.

## Evidencia de Villarrica (lectura)
- GI-20261209-000068: salida desde bodega −2 lijas y −4 mantenedores WK-635; entrega firmada de 1 lija y 3 mantenedores. Se informó que una unidad de cada material quedó físicamente en el vehículo.
- GI-20261210-000071: simulación sin entrega física; registró otro egreso de una unidad de cada material. No revertir esta simulación ni cambiar el estado de ninguna guía en este tramo.
- La base compartida tiene create_complementary_dispatch_v2, register_dispatch_delivery_v2 y start_delivery_route_v1. No tiene list_delivery_carryover_v1 ni register_dispatch_delivery_carryover_v1. No aplicar la migración 20261209165500 sin corregir su inferencia de custodia: un pendiente de guía no prueba existencia en el vehículo.

## Contrato
1. Una salida física de bodega crea una sola salida en su historial y carga el saldo del vehículo. El vehículo es una custodia del mismo inventario, no otra base ni otro motor de stock.
2. Registrar el resultado por línea. Diferenciar lo entregado, el excedente no requerido pero constatado en el vehículo, y lo que falta o no se encontró. Solo el excedente constatado es reutilizable; el faltante queda en revisión de Bodega y no se convierte en retorno.
3. El exceso a una sede autorizada se registra aumentando la cantidad efectiva de la guía destino asignada y sin firma. Se consume el saldo disponible del vehículo una sola vez, en la misma transacción y con trazabilidad a origen, destino, material, responsable, fecha y motivo. No agregar salida de bodega. El pendiente de la sede origen solo puede bajar si fue justificado como no requerido, no por figurar como entrega a otra sede.
4. Impedir el uso si la custodia física no está confirmada, si el saldo es insuficiente, si la guía ya está firmada, si la instalación no está autorizada o si se intenta consumir dos veces. Mantener permisos, máximos, presupuesto y firma actuales.
5. El cierre de ruta no devuelve material automáticamente. Solo un retorno físicamente confirmado suma a bodega, una vez. El faltante conserva revisión; las unidades custodiadas deben quedar identificables sin presentarlas como entregadas.
6. La guía del cliente muestra solo cantidades entregadas a esa instalación. Motivo y cadena de custodia son internos. No alterar impresiones, correos ni productos ajenos en este tramo.

## Pruebas de aceptación (por ejecutar, con datos aislados)
| Caso | Resultado obligatorio |
|---|---|
| Cargar 2 lijas y 4 envases; firmar recepción de 1 y 3 | Bodega −2/−4 una vez; cliente 1/3; queda 1/1 bajo custodia del vehículo o revisión, según declaración por línea. |
| No estaba o no se encontró | No utilizable como sobrante; revisión de Bodega. Sin movimiento fantasma. |
| No requerido, consta en vehículo; otra sede con guía asignada recibe 1/1 | Se consume la custodia; cantidades figuran solo en la guía de destino; delta de Bodega de esta entrega = 0. |
| Reintento o dos peticiones concurrentes sobre las mismas unidades | Solo se materializa una entrega; saldo nunca negativo, sin egresos duplicados. |
| Material físicamente devuelto o cierre de ruta con saldo | Aumenta Bodega solo al registrar el retorno confirmado. Cerrar por sí solo no cambia existencias. |

No desplegar en producción, no aplicar SQL a la base compartida con Preview y no editar GI0068/GI0071. Validar integración y regresiones con datos aislados antes de solicitar aprobación del cambio.