# ALEMSI · Perfiles configurables por función (22-12-2026)
Acuerdo de Alejandro: cargo/nombre libre (ej. Recursos Humanos); actividades fijas del sistema, permisos elegibles por perfil. No se confunde nombre de cargo con privilegios. Permitir múltiples funciones en una empresa pequeña.
 
## Definición 
- Catálogo en `src/lib/operational-capabilities.ts`: cada módulo tiene acciones reales de consulta, creación, administración, confirmación, autorización o cierre, según corresponda. Se marcan individualmente en creación/edición del perfil; ninguna casilla inventa acceso a una acción desconocida.
- Admin Total: todos los derechos, incluida administración técnica, soporte y control del estado del servicio. No puede desactivarse a sí mismo ni perder acceso por otras cuentas.
- Gerencia: operación completa, maestros, costos, administración de perfiles y correos. No configura aspectos técnicos ni desactiva el servicio; no asigna Admin Total o permisos técnicos. La autorización de un despacho conserva solicitante y aprobador; no se autoautoriza.
- Operaciones: tareas operativas, consulta de maestros, administración de campañas y circuito de abastecimiento / preparación / entrega según asignación. No administra usuarios ni maestros por defecto.
- Supervisora: consulta de su ámbito, levantamientos, guías y recepción/entrega de instalaciones asignadas, actualización de contactos del directorio; sin edición de maestros por defecto.
- Finanzas: costos, facturas y sus períodos, vencimientos y estados de pago; por defecto no registra operaciones físicas ni modifica maestros. Bodega: stock, recepción física, preparación y despacho, sin acceso técnico.
- Los perfiles base son plantillas, no límites artificiales para puestos acumulados. El administrador autorizado puede delegar capacidades no técnicas que posee, siempre conservando alcance y el registro de auditoría de la modificación.
 
## Activación segura, pendiente
1. Versionar catálogo y perfiles dinámicos (nombre, permisos, identidad/alcance) en la base única; asignación separada de Auth. Mantener roles existentes como plantillas de compatibilidad hasta migrar las políticas.
2. Conectar cada acción de servidor y función SQL/RLS a la comprobación central de permiso + ámbito. Revisar todas las funciones actualmente ligadas a roles literales, incluidas recepción, guías, maestros, perfiles, finanzas; usar denegación predeterminada. No permitir que la interfaz se limite a ocultar botones mientras un endpoint sigue aceptando la operación.
3. Construir pantalla de creación y edición con columnas «Consultar», «Crear», «Administrar», «Confirmar», «Autorizar» y «Cerrar» solo donde correspondan. Vista previa de alcance y usuarios afectados. No mostrar permisos aún sin conexión segura.
4. Validar pruebas por perfil desde sesión real y acceso RPC: custom sin permiso no consulta ni escribe por URL directa; Supervisora no edita maestro o sede ajena; Finanzas ve costos y vencimientos, no mueve inventario; Gerencia no toma Admin Total; revocar permiso surte efecto en próxima operación. Guardar auditoría y conservar permisos anteriores de producción hasta intervención coordinada.
 
**Estado:** catálogo fijo y esquema/RPC de borradores versionados y probados en PGlite; perfiles dinámicos y casillas aún no operativos. El borrador guarda nombre, alcance, permisos y auditoría sin asignarse a cuentas ni otorgar ningún permiso. La extraordinaria requiere migración. La gestión de usuarios de Gerencia no se incorpora a esta versión: primero se debe implementar invitación por correo verificado y proteger las correcciones de identidad, sin extender el mecanismo de clave temporal común. No se ha cambiado ninguna cuenta ni base.
