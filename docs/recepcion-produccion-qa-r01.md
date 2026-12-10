# Recepción V1 en Production · 2026-12-10

Una sola conexión: `vxqxbjkttymgvyskzheu`. V2/V3 requieren su ref explícito y HTTPS en el host exacto, aun en producción. La pantalla Admin Total confirma documento e inventario de forma atómica. Admin y Bodega guardan la recepción parcial contra OC sin mover stock; Finanzas y Gerencia cotejan el documento pendiente. Bodega no puede confirmar inventario ni usar V3.

Migración aplicada en la base compartida: `20261210022403 recepcion_parcial_perfiles_operativos`, MD5 `71a53b2ece94ae9e25fd60e22af6eea6`. Mantiene el índice de identidad de folio, el bloqueo de saldo, el camino V2 ordinario y los roles existentes. El respaldo previo contiene las funciones y sus permisos.

Evidencia directa en base: `QA-R01-9535875d`, dos facturas, 5 unidades, dos movimientos; reintento idempotente; reversión completa. Admin, Finanzas y Gerencia del entorno, Bodega emulada dentro de la transacción porque no hay un perfil Bodega activo. Prueba de extremo a extremo por navegador es otra evidencia. El SQL del ensayo está en `tests/qa-r01-recepcion-perfiles-vxq.sql`.

Correo: destinatarios con dominio exacto `@alemsi.cl` o la dirección Gmail verificada; TO/CC se validan antes de conectarse. SII y QA-R01 bloqueados. No se envían guías firmadas sin adjunto. No se agrega comunicación ni integración con el SII.
