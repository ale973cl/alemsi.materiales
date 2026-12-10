# QA operativo ALEMSI Materiales V1 · 10-12-2026

**Estado: CSV generado; falta verificar su carga. Circuito no certificado.** Producción: [ALEMSI Materiales](https://alemsi-materiales.vercel.app/) en [`main@2a561da`](https://github.com/ale973cl/alemsi.materiales/commit/2a561dafc17fe40d920367ecfc788e77251d820f). El despliegue actual de Vercel mostró ese SHA y el dominio público. Se leyeron el método v6, PORTAFOLIO, STATE, DECISIONES, BITACORA e historial; las observaciones operativas de este informe son por interfaz, sin SQL, consola ni API de la app.

| Fase · paso | Resultado | Clics desde la vista indicada | Tiempo | Error exacto / evidencia |
|---|---|---:|---|---|
| 0 · Inicio → Consultar stock | ✅ Línea base leída | 1 | No medido a render completo | «15 materiales con stock»; «Saldo Kardex 609», «Reservado 0», «Disponible 609». Captura Bodega / Existencias. |
| 0 · Entregas → En entrega | ✅ Pendientes identificados | 1 dentro de Entregas | No medido | Ruta del 09-12-2026, 10 paradas: 8 en tránsito, 1 parcial y 1 conforme. Captura Seguimiento de rutas. |
| 1 · Administración → Clientes → Importar → Guía de uso | ✅ Flujo CSV identificado | 4 desde otro módulo | No medido | «Importación administrativa CSV. Sin cambios hasta confirmar.» y «Seleccionar CSV único». Guía: «Entrega contrato y prompt a la IA. Adjunta el contrato, bases o anexos en Meta AI, Gemini o ChatGPT y pega el prompt». No hay campo para cargar el PDF de licitación ni reconocimiento dentro de ALEMSI. El PDF específico tampoco llegó adjunto. Captura del importador. |
| 1 · Crear 4 clientes, centros, contratos e instalaciones | No ejecutado | — | — | Se preparó un CSV de muestra desde una licitación disponible; no se confirmó ninguna alta. |
| 2 · Stock base, máximos y conciliación | No ejecutado | — | — | No se alteró inventario. |
| 3 · Campaña, levantamientos y carencias | No ejecutado | — | — | No se creó campaña. |
| 4 · OC, recepción completa, exceso, faltante, reasignación | No ejecutado | — | — | No se guardaron OC ni facturas. |
| 5 · Entregas existentes, 3 totales, 2 parciales y sobrante | No ejecutado | — | — | No se firmaron ni cerraron las entregas existentes. |
| 6 · Indicadores y coherencia | Observación parcial | 0 al cargar Inicio | No medido | En Inicio: 10 registradas = 8 en tránsito + 1 conforme + 1 con incidencias; concuerda con En entrega. No valida cantidades o montos entre módulos. |

## Inventario inicial y esperado sin movimientos

| Artículo / dato | Mostrado al inicio | Esperado al detener | Lectura posterior |
|---|---:|---:|---|
| Saldo total Kardex | 609 | 609 | No repetida |
| Reservado | 0 | 0 | No repetida |
| Disponible | 609 | 609 | No repetida |
| Bolsa Vanni 70×90 | 28 | 28 | No repetida |
| Bolsa Vanni 80×110 | 6 | 6 | No repetida |
| WK-550 envase 1 L | 27 | 27 | No repetida |
| Guantes látex talla L | 108 | 108 | No repetida |
| Guantes nitrilo talla M | 54 | 54 | No repetida |
| Paño Spongi pack 3 | 51 | 51 | No repetida |

En tránsito: Pucón, Loncoche, Edificio Consistorial, Gorbea, Pitrufquén, Carahue, Nueva Imperial y Trovolhue. Parcial: Villarrica. Conforme: Freire.

## Hallazgos por impacto
1. **Alcance confirmado:** el PDF se procesa fuera de ALEMSI con el prompt de la app. ALEMSI recibe el CSV. No es un defecto que el importador no lea PDF directamente.
2. **Fricción:** «Copiar prompt para IA» no indica en el botón que la extracción sucede fuera del sistema; la aclaración está en Guía de uso. El encabezado de importación también se repite en dos niveles.
3. **Continuidad:** cargar el CSV preparado y leer el resultado del importador. No se modificó código ni se certificó el circuito.

## Cambios
- ALEMSI: ninguna alta, ajuste de stock, entrega, configuración, permiso, correo ni cambio de código.
- Método/portafolio: Casino Mamuil Malal en pausa según [`d71a912`](https://github.com/ale973cl/metodo-araucaniashop/commit/d71a912eeb0d4fb820adf1a132d89a581d3a6fc0). No se tocaron repositorios del Casino.
- Esta rama contiene documentación de QA; el entorno comprobado sigue siendo producción `2a561da`.

**Traspaso:** `work/qa-ciclo-completo-20261210` · última vista comprobada: Guía de uso del importador · evidencia: capturas de Inicio, Existencias, En entrega e importador durante la sesión · bloqueo: Chrome denegó la selección del archivo · siguiente acción: cargar en vista previa y comprobar validaciones.

## Continuación: extracción con el prompt de ALEMSI
Alejandro confirmó PDF → prompt copiado de la interfaz → CSV → carga en ALEMSI. Se usaron para la prueba preliminar las bases técnicas y administrativas disponibles de Aseo Nacional 2026, Comercial Santa Elena S.A. CSV UTF-8 separado por punto y coma, 15 columnas, 10 filas de instalaciones. Las bases identifican el licitante, el servicio y los sitios; no documentan RUT del cliente ni centros de costo. Se dejaron en blanco los campos no acreditados; el prompt no incluye columna de centro de costo. Se intentó cargar en «Seleccionar CSV único». Chrome rechazó la selección por falta de acceso a URLs de archivo de la extensión. ALEMSI no recibió el archivo: no hay resultado de vista previa ni registros creados.
