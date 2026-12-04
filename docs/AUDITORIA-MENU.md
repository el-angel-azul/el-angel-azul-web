# Menú administrativo auditado

Fuente: `assets/js/modules/admin-navigation.js`. Las rutas indicadas se navegan como hash del panel. Los accesos sin ruta son pendientes. Los roles indican los declarados en la entrada principal. La función `visibleCategories` selecciona la ruta alternativa cuando corresponde para Atención y Caja.

## estudiantil

### Inicio

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Dashboard general | /admin | admin, agencia | — |

### Comercial

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Colegios | /admin/colegios | admin, agencia | — |
| Reuniones informativas | /admin/comercial?vista=reuniones | admin, vendedor | — |
| Oportunidades comerciales | /admin/comercial | admin, vendedor | — |
| Vendedores | /admin/comercial?vista=reportes&seccion=vendedores | admin | — |
| Propuestas comerciales | /admin/comercial?vista=propuestas | admin, vendedor | — |
| Productos estudiantiles | /admin/comercial?vista=productos | admin, vendedor | — |

### Contratos y grupos

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Contratos grupales | /admin/contratos | admin, agencia | — |
| Grupos activos | /admin/grupos?estado=activo | admin, agencia | — |
| Contratos pendientes | /admin/atencion?vista=cuenta-grupal&estado=borrador | admin, atencion | — |
| Historial de contratos | /admin/atencion?vista=cuenta-grupal&estado=inactivo | admin, atencion | — |

### Atención al Cliente

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Pasajeros | /admin/pasajeros | admin, agencia | /admin/atencion?vista=pasajeros |
| Nuevas inscripciones | /admin/atencion?vista=alta | admin, atencion | — |
| Fichas de adhesión | /admin/fichas | admin, agencia | /admin/atencion?vista=fichas |
| Documentación | /admin/atencion?vista=pasajeros&pendiente=documentacion | admin, atencion | — |
| Solicitudes | /admin/atencion?vista=inicio | admin, atencion | — |
| Bajas | /admin/atencion?vista=bajas | admin, atencion | — |
| Reincorporaciones | /admin/caja?seccion=rehabilitaciones | admin, caja | — |

### Finanzas y Caja

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Cobranzas | /admin/pagos | admin, agencia | /admin/caja?seccion=cobranzas |
| Caja | /admin/caja | admin, agencia, caja | — |
| Transferencias | /admin/caja?panel=comprobantes | admin, agencia, caja | — |
| Estados de cuenta individuales | /admin/atencion?vista=pasajeros&seccion=cuenta | admin, atencion | — |
| Estados de cuenta grupales | /admin/atencion?vista=cuenta-grupal | admin, atencion | — |
| Morosidad | /admin/atencion?vista=mora | admin, atencion | — |
| Refinanciaciones | /admin/atencion?vista=refinanciaciones | admin, atencion | — |
| Liberados | /admin/atencion?vista=cuenta-grupal&seccion=liberados | admin, atencion | — |
| Devoluciones | /admin/caja?panel=devoluciones | admin, agencia, caja | — |
| Conciliaciones | /admin/caja?panel=transferencias | admin, agencia, caja | — |

### Operaciones

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Calendario de viajes | /admin/operaciones | admin, agencia, operaciones | — |
| Próximas salidas | /admin/operaciones?estado=proximas | admin, agencia, operaciones | — |
| Contingentes | /admin/operaciones?estado=todas | admin, agencia, operaciones | — |
| Transporte | Pendiente | — | — |
| Hotelería | Pendiente | — | — |
| Coordinadores | Pendiente | — | — |
| Control previo al viaje | /admin/operaciones?seccion=control | admin, agencia, operaciones | — |

### Reportes

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Comerciales | /admin/comercial?vista=reportes | admin, vendedor | — |
| Financieros | /admin/pagos?informe=cartera | admin | — |
| Operativos | /admin/operaciones?seccion=reporte | admin, agencia, operaciones | — |

## tradicional

### Inicio

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Dashboard general | /admin/turismo?vista=inicio | admin, agencia | — |

### Paquetes turísticos

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Catálogo de paquetes | /admin/turismo | admin, agencia | — |
| Destinos | /admin/turismo?vista=destinos | admin, agencia | — |
| Disponibilidad | /admin/turismo?vista=disponibilidad | admin, agencia | — |

### Ventas y reservas

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Clientes | /admin/turismo?vista=cobranzas&seccion=clientes | admin, agencia | /admin/caja?unidad=turismo&seccion=clientes |
| Consultas | /admin/turismo?vista=consultas | admin, agencia | — |
| Reservas | /admin/turismo?vista=reservas | admin, agencia | — |
| Ventas | /admin/turismo?vista=cobranzas&seccion=ventas | admin, agencia | /admin/caja?unidad=turismo&seccion=ventas |
| Pagos | /admin/turismo?vista=cobranzas&seccion=pagos | admin, agencia | /admin/caja?unidad=turismo&seccion=pagos |

### Operaciones

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Próximas salidas | /admin/turismo?vista=salidas | admin, agencia | — |
| Pasajeros | /admin/turismo?vista=pasajeros | admin, agencia | — |
| Proveedores | /admin/turismo?vista=proveedores | admin, agencia | — |

### Reportes

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Ventas | /admin/turismo?vista=cobranzas&seccion=reportes | admin, agencia | /admin/caja?unidad=turismo&seccion=reportes |
| Reservas | /admin/turismo?vista=reservas&informe=1 | admin, agencia | — |
| Cobranzas | /admin/caja?unidad=turismo&panel=cierres | admin, agencia, caja | — |

## compartida

### Configuración

| Entrada | Ruta preferida | Roles declarados | Alternativa |
|---|---|---|---|
| Usuarios | /admin/configuracion?vista=usuarios | admin | — |
| Roles y permisos | /admin/configuracion?vista=perfiles | admin | — |
| Sucursales | Pendiente | — | — |
| Numeraciones | /admin/configuracion?vista=numeraciones | admin | — |
| Medios de pago | Pendiente | — | — |
| Cuentas financieras | Pendiente | — | — |
| Reglas de negocio | /admin/configuracion?vista=reglas | admin | — |
| Plantillas documentales | Pendiente | — | — |
| Automatizaciones | Pendiente | — | — |
| Integraciones | /admin/configuracion?vista=integraciones | admin | — |
| Importaciones | Pendiente | — | — |
| Auditoría | /admin/configuracion?vista=auditoria | admin | — |

## Diferencias observadas

- La jerarquía mantiene los rótulos solicitados. Selector en encabezado por pedido posterior y sin duplicado lateral. Breadcrumbs retirados por pedido posterior.
- Contratos pendientes e historial comparten el mismo destino con filtros. El historial del listado no acredita por sí solo auditoría de versiones.
- Propuestas y agenda se gestionan junto con oportunidades. Logística por salida conserva datos de transporte, hotelería y coordinación. Los tres accesos transversales aún carecen de ruta.
- En Tradicional las ventas, clientes y pagos reutilizan el registro presencial. Destinos y disponibilidad se editan en catálogo. Reservas y Proveedores se probaron como pantallas activas.
- Configuración agrupa diagnóstico y Auditoría. Los roles se asignan por configuración de servidor. Las filas sin URL en este árbol siguen pendientes.
- `activeDestination` resuelve rutas anteriores y el submódulo con query más específica. `admin-role-matrix.test.js` cubre autorización de API. La suite `admin-workspace` pasó 79/81 comprobaciones. Faltan los resultados de exportación y del acceso de prueba a Auditoría. La enumeración de todas las combinaciones de ruta, perfil y teclado sigue pendiente.

## Comprobación posterior

La suite del panel pasó 81 de 81 controles en el seguimiento. La comprobación del ancho espera a que se cargue la tabla de pasajeros. Auditoría se abrió desde el menú vigente y desde el detalle de pasajero. Se verificaron el filtro real de eventos y la exportación Excel con una copia local de la misma versión utilizada en el navegador. Los ítems sin ruta y las diferencias de alcance conservan su estado.
