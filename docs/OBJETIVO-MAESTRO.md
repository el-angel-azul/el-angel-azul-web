# OBJETIVO MAESTRO — FINALIZACIÓN DEL SISTEMA EL ÁNGEL AZUL

A partir de este momento, tu objetivo principal es finalizar, reorganizar, integrar y verificar el sistema integral de gestión de El Ángel Azul.

No quiero que sigas trabajando como si cada solicitud fuera una tarea independiente. Necesito que tengas una visión global del proyecto, entiendas el funcionamiento de la empresa y trabajes de manera autónoma hasta completar el objetivo general.

Retomá desde el estado actual del repositorio. No vuelvas a empezar desde cero.

Utilizá todos los prompts anteriores, documentos, auditorías, reglas de negocio, conversaciones disponibles, archivos de planificación y funcionalidades existentes.

# 1. OBJETIVO PRINCIPAL

Construir un sistema integral, profesional, funcional y centralizado que permita administrar toda la operación de El Ángel Azul desde una única plataforma.

El sistema debe contar con:

- Una estructura administrativa clara.
- Dos unidades de negocio diferenciadas.
- Procesos comerciales conectados.
- Gestión contractual.
- Gestión de pasajeros.
- Gestión financiera.
- Cobranzas.
- Caja.
- Gestión documental.
- Operaciones.
- Automatizaciones.
- Portal del cliente.
- Reportes.
- Seguridad.
- Permisos.
- Auditoría.

No quiero módulos aislados ni funcionalidades repetidas.

Cada funcionalidad debe formar parte de un proceso empresarial real.

Tu objetivo no es terminar una pantalla, una tarea o un módulo. Tu objetivo es terminar el sistema completo dentro del alcance técnicamente posible.

# 2. AUDITORÍA Y REORGANIZACIÓN DEL SISTEMA ACTUAL

Antes de seguir agregando funcionalidades, revisá integralmente lo que ya existe.

Identificá:

- Páginas duplicadas.
- Módulos que cumplen la misma función.
- Componentes repetidos.
- Rutas redundantes.
- Formularios duplicados.
- Funcionalidades desconectadas.
- Tablas de base de datos redundantes.
- Diferentes fuentes de información para un mismo dato.
- Botones que no funcionan.
- Pantallas incompletas.
- Datos simulados.
- Navegación innecesaria.
- Procesos administrativos mal ubicados.
- Inconsistencias visuales.
- Funcionalidades desarrolladas anteriormente que dejaron de estar accesibles.

Revisá también los PR, ramas y desarrollos existentes, especialmente los relacionados con Atención al Cliente, fichas de adhesión, pasajeros y cuentas financieras.

No elimines funcionalidades útiles.

Consolidá, reutilizá y reorganizá lo existente.

Si dos módulos realizan la misma tarea, definí cuál debe ser la fuente principal y unificá su funcionamiento.

No elimines rutas, tablas o registros históricos sin verificar sus dependencias.

# 3. ESTRUCTURA GENERAL DEL PANEL ADMINISTRATIVO

El Ángel Azul tiene dos unidades de negocio:

## TURISMO TRADICIONAL

Dedicado a la comercialización de paquetes turísticos.

## TURISMO ESTUDIANTIL

Dedicado a viajes de egresados, contratos grupales, pasajeros, financiaciones y operaciones.

Quiero que exista un selector de unidad de negocio claramente visible dentro del panel administrativo.

Al cambiar de unidad, debe cambiar la navegación y el contexto de trabajo.

No quiero que todos los módulos de ambas unidades aparezcan mezclados en una barra lateral interminable.

Las funcionalidades compartidas, como usuarios, permisos, caja, cuentas financieras y configuraciones generales, deben utilizar una infraestructura común con una correcta separación de operaciones.

# 4. ESTRUCTURA DEL PANEL — TURISMO TRADICIONAL

La navegación principal debe ser simple.

## Inicio

- Resumen comercial.
- Paquetes activos.
- Consultas.
- Reservas.
- Ventas.
- Próximas salidas.

## Paquetes turísticos

- Catálogo.
- Crear paquete.
- Destinos.
- Fotografías.
- Descripciones.
- Precios por persona.
- Disponibilidad.
- Fechas.
- Servicios incluidos.
- Publicación en la página web.

## Ventas y reservas

- Consultas comerciales.
- Clientes.
- Reservas.
- Ventas.
- Pagos.
- Documentación.

## Operaciones

- Próximas salidas.
- Pasajeros.
- Proveedores.
- Servicios contratados.

## Reportes

- Ventas.
- Reservas.
- Cobranzas.
- Rendimiento de paquetes.

El sector de turismo tradicional debe mantenerse simple. No trasladar innecesariamente toda la complejidad del turismo estudiantil a esta unidad.

Conservar las funcionalidades existentes que ya estén operativas.

# 5. ESTRUCTURA DEL PANEL — TURISMO ESTUDIANTIL

Quiero una navegación principal organizada en pocos módulos, con submódulos y pestañas internas.

La siguiente estructura debe utilizarse como arquitectura objetivo, adaptándola al código existente.

## 01. INICIO

Dashboard general de la unidad estudiantil.

Mostrar:

- Contratos activos.
- Pasajeros inscritos.
- Inscripciones pendientes.
- Cobranzas del día.
- Cobranzas del mes.
- Deuda vencida.
- Pasajeros fuera de plan.
- Transferencias pendientes.
- Próximos viajes.
- Alertas administrativas.
- Documentación pendiente.
- Actividad reciente.

Cada indicador debe permitir acceder al módulo correspondiente.

## 02. COMERCIAL

Centralizar todo lo relacionado con la venta anterior a la inscripción de pasajeros.

Submódulos:

- Colegios.
- Reuniones informativas.
- Oportunidades comerciales.
- Vendedores.
- Propuestas.
- Productos estudiantiles.

El vendedor debe poder recorrer todo el proceso comercial desde el contacto con un colegio hasta la firma de un contrato.

Los precios y las financiaciones deben administrarse dentro del contexto del contrato correspondiente, evitando crear pantallas independientes innecesarias.

## 03. CONTRATOS Y GRUPOS

Este debe ser uno de los módulos principales del sistema.

Mostrar todos los contratos grupales organizados por:

- Colegio.
- Producto.
- Destino.
- Temporada.
- Vendedor.
- Fecha de viaje.
- Estado.
- Cantidad de pasajeros.
- Estado financiero.

Cada contrato grupal debe funcionar como un espacio de trabajo completo.

Al ingresar a un contrato, mostrar las siguientes pestañas:

### Resumen

Información general, indicadores, alertas y estado del grupo.

### Contrato

Información contractual, condiciones comerciales, servicios y versiones firmadas.

### Suscriptores

Los dos tutores firmantes del contrato grupal.

### Pasajeros

Listado completo de pasajeros asociados.

### Inscripciones

Fichas de adhesión pendientes, aprobadas, rechazadas o incompletas.

### Precios y financiación

Historial de precios, opciones de financiación y condiciones comerciales.

### Estado de cuenta grupal

Información financiera consolidada y detalle por pasajero.

### Liberados

Reglas, elegibilidad, cálculos, asignaciones y beneficios.

### Documentación

Contratos, archivos, adendas y documentos del grupo.

### Operaciones

Fechas de viaje, contingentes, transporte, hotelería y organización.

### Historial

Cambios, usuarios, acciones y auditoría.

No quiero que un empleado tenga que navegar por diez módulos diferentes para administrar un mismo colegio.

Desde la ficha del contrato grupal debe poder acceder a toda su información.

## 04. ATENCIÓN AL CLIENTE

Este módulo debe estar diseñado para resolver rápidamente las tareas administrativas diarias.

Submódulos:

- Buscador de clientes.
- Pasajeros.
- Nuevas inscripciones.
- Fichas de adhesión.
- Documentación pendiente.
- Solicitudes.
- Bajas.
- Reincorporaciones.

El buscador debe permitir encontrar un pasajero mediante:

- Nombre.
- Apellido.
- DNI.
- Número de cliente.
- Número de contrato grupal.
- Número de contrato individual.
- Colegio.
- Código de barras, cuando corresponda.

Cada pasajero debe tener una ficha centralizada.

### Pestañas de la ficha del pasajero

- Resumen.
- Datos personales.
- Responsables legales.
- Contrato y adhesión.
- Plan de financiación.
- Cuotas y vencimientos.
- Estado de cuenta.
- Pagos y recibos.
- Chequera.
- Documentación.
- Refinanciaciones.
- Bajas.
- Historial.

Desde esta ficha se deben poder ejecutar las acciones correspondientes según los permisos del empleado.

No crear diferentes fichas de un mismo pasajero dependiendo del módulo desde el cual se accede.

Debe existir una única ficha principal reutilizable.

## 05. FINANZAS Y CAJA

Centralizar todas las operaciones económicas.

Submódulos:

### Cobranzas

- Buscar pasajero.
- Consultar deuda.
- Seleccionar cuota.
- Registrar pago.
- Emitir recibo.
- Actualizar estado de cuenta.

### Caja

- Apertura.
- Caja actual.
- Ingresos.
- Egresos.
- Retiros.
- Cierre.
- Arqueo.
- Historial.

### Transferencias

- Comprobantes recibidos.
- Pendientes de verificación.
- Acreditaciones.
- Rechazos.
- Conciliaciones.

### Estados de cuenta

- Individuales.
- Grupales.
- Movimientos.
- Cargos.
- Pagos.
- Ajustes.
- Saldos.

### Morosidad

- Próximos vencimientos.
- Cuotas vencidas.
- Segundo vencimiento.
- Pasajeros en riesgo.
- Pasajeros fuera de plan.

### Refinanciaciones

- Solicitudes.
- Precios actualizados.
- Nuevos planes.
- Historial.
- Autorizaciones.

### Liberados

- Proyecciones.
- Elegibilidad.
- Cálculos.
- Confirmaciones.
- Asignaciones.

### Devoluciones y ajustes

- Liquidaciones.
- Notas de crédito.
- Reversiones.
- Devoluciones.
- Autorizaciones.

Estos submódulos deben utilizar el mismo registro financiero.

No duplicar pagos, saldos, cuotas o movimientos dependiendo de la pantalla.

## 06. OPERACIONES

Centralizar todo lo relacionado con la organización de los viajes.

Submódulos:

- Calendario de viajes.
- Próximas salidas.
- Contingentes.
- Pasajeros por viaje.
- Transporte.
- Hotelería.
- Coordinadores.
- Itinerarios.
- Documentación operativa.
- Control previo a la salida.

Permitir consultar el estado financiero y documental de cada pasajero antes del viaje.

Los datos deben provenir de los contratos y pasajeros existentes.

No volver a cargar manualmente pasajeros que ya están registrados.

## 07. REPORTES

Organizar los reportes por categoría.

### Comerciales

- Contratos por vendedor.
- Ventas por temporada.
- Colegios.
- Conversión comercial.
- Pasajeros estimados frente a inscritos.

### Financieros

- Cobranzas.
- Morosidad.
- Deuda vencida.
- Proyecciones.
- Cierres de caja.
- Refinanciaciones.
- Devoluciones.
- Liberados.

### Operativos

- Pasajeros por destino.
- Contingentes.
- Ocupación.
- Próximas salidas.
- Documentación pendiente.

Todos los reportes deben utilizar datos reales.

# 6. CONFIGURACIÓN GENERAL DEL SISTEMA

Crear una sección de configuración compartida, accesible según permisos.

Incluir:

- Usuarios.
- Roles.
- Permisos.
- Sucursales.
- Unidades de negocio.
- Numeración de contratos.
- Numeración de clientes.
- Medios de pago.
- Cuentas bancarias.
- Cajas.
- Reglas de financiación.
- Reglas de vencimientos.
- Reglas de morosidad.
- Reglas de liberados.
- Reglas de bajas.
- Reglas de fechas de viaje.
- Plantillas de contratos.
- Plantillas de documentos.
- Notificaciones.
- Automatizaciones.
- Integraciones.
- Importaciones.
- Auditoría.
- Copias de seguridad.

No distribuir las configuraciones generales arbitrariamente por todo el panel.

Las excepciones específicas deben administrarse dentro del contrato o plan correspondiente.

# 7. REGLAS PARA EVITAR DUPLICACIONES

Esta instrucción es fundamental.

Una entidad debe tener una única fuente de verdad.

Por ejemplo:

- Un colegio no debe existir duplicado en Comercial y Contratos.
- Un pasajero no debe existir duplicado en Atención, Finanzas y Operaciones.
- Una cuota no debe existir duplicada en Financiación y Cobranzas.
- Un pago no debe registrarse dos veces para aparecer en Caja y Estado de Cuenta.
- Un contrato no debe tener diferentes versiones editables desconectadas.
- Un saldo no debe calcularse de manera diferente según la pantalla.
- Un liberado no debe registrarse independientemente en Finanzas y Contratos.

Puede haber diferentes vistas de una misma entidad, pero todas deben consultar y modificar la misma fuente de información mediante servicios consistentes.

Centralizá la lógica de negocio.

Reutilizá componentes, formularios, servicios, validaciones y consultas.

No copies código para resolver funcionalidades equivalentes.

# 8. FLUJO OPERATIVO OBLIGATORIO

El recorrido completo del sistema estudiantil es:

REUNIÓN INFORMATIVA  
→ PROPUESTA COMERCIAL  
→ CONTRATO GRUPAL  
→ ASIGNACIÓN DE PRODUCTO  
→ INSCRIPCIÓN  
→ FICHA DE ADHESIÓN  
→ PASAJERO  
→ CONTRATO INDIVIDUAL  
→ PLAN DE FINANCIACIÓN  
→ CUOTAS  
→ CHEQUERA  
→ COBRANZAS  
→ ESTADO DE CUENTA  
→ CONTROL FINANCIERO  
→ CONTINGENTE  
→ VIAJE.

Este recorrido debe funcionar de punta a punta.

Los procesos de baja, refinanciación, liberados, documentación y caja deben integrarse transversalmente.

# 9. REGLAS DE NEGOCIO QUE NO DEBÉS OLVIDAR

## Productos

Los productos representan destinos, tipos de viaje y temporadas.

Ejemplos:

- Villa Carlos Paz Primaria.
- Villa Carlos Paz Secundaria.
- Bariloche.
- Camboriú.

Cada producto puede tener múltiples contratos grupales.

Cada contrato grupal puede tener múltiples pasajeros.

## Numeración

Actualmente el correlativo de contratos proviene de Excel.

Ejemplos históricos:

- 35324.
- 51826.
- 66727.

El número combina un correlativo y el año correspondiente.

Ejemplo:

66727 = correlativo 667 + año 27.

Contrato individual:

66727-01.

El número de cliente es independiente.

Automatizar las numeraciones, conservar los códigos históricos y evitar duplicados mediante transacciones seguras.

No inicializar correlativos definitivos de producción sin verificar el historial.

## Contratos grupales

Requieren dos tutores suscriptores.

Deben conservar:

- Colegio.
- Producto.
- Vendedor.
- Condiciones comerciales.
- Servicios.
- Fecha de firma.
- Fecha de viaje.
- Financiaciones.
- Documentación firmada.

Los contratos firmados deben conservar sus condiciones originales aunque posteriormente cambie el producto.

## Precios

Los define principalmente el vendedor.

Debe existir un historial de precios.

Cada pasajero conserva el precio correspondiente a su inscripción mientras mantenga las condiciones del plan.

## Financiaciones

Cada pasajero puede elegir individualmente entre tres opciones de financiación.

Ejemplo real:

- $1.350.000 en dos cuotas.
- Seis cuotas de $248.000.
- Doce cuotas de $134.000.

Estos valores son ejemplos, no configuraciones globales.

Cada contrato puede tener diferentes condiciones.

## Vencimientos

Cada cuota puede tener un primer y segundo vencimiento.

Generalmente existe una diferencia de $20.000, pero puede variar.

Debe ser configurable.

## Morosidad

Actualmente se utiliza una tolerancia aproximada de dos meses para la pérdida del plan.

Debe ser configurable.

No confundir recargo, vencimiento, morosidad, pérdida del plan y pérdida de reserva.

Las condiciones históricas pueden ser diferentes.

## Refinanciación

Cuando el pasajero pierde su plan, pierde las condiciones del precio congelado y puede perder su reserva.

Si solicita reincorporarse, debe refinanciarse utilizando el precio actualizado y las condiciones aplicables.

Conservar los pagos y planes anteriores.

## Liberados

Existe una regla informada de un liberado cada 100 pasajeros y un contrato histórico que establece uno cada 10.

No asumir cuál es universalmente correcta.

Debe configurarse por contrato.

También contemplar:

- Control 60 días antes de la salida.
- Pasajeros totalmente pagados.
- Cumplimiento de vencimientos.
- Historial de mora.
- Condiciones de cumplimiento grupal.
- Pasajeros fuera de plan.
- Liberados proyectados y confirmados.

## Bajas

El tutor presenta una solicitud escrita o presencial.

La empresa verifica el estado de cuenta.

La regla operativa informada exige que el pasajero esté al día.

La liquidación depende de las cláusulas contractuales y debe contemplar:

- Valor actualizado del viaje.
- Retenciones.
- Pagos anteriores.
- Devolución.

No inventar porcentajes.

Registrar todas las solicitudes y permitir revisión administrativa conforme a las condiciones legales y contractuales aplicables.

## Caja

La empresa realiza apertura, cierre y arqueo diario.

Automatizar:

- Saldo inicial.
- Ingresos.
- Egresos.
- Efectivo.
- Transferencias.
- Saldo esperado.
- Efectivo contado.
- Diferencias.
- Cierre.
- Autorizaciones.

## Inscripción

Debe poder realizarse presencialmente o desde la casa del tutor.

Ambas modalidades deben utilizar las mismas validaciones y base de datos.

## Fechas de viaje

El mes de firma influye en el mes de viaje.

La tabla exacta de correspondencia está pendiente de confirmación.

Si el viaje corresponde a septiembre, normalmente debe terminar de pagarse en agosto.

Preparar reglas configurables.

# 10. INTEGRIDAD FINANCIERA

La arquitectura financiera debe ser consistente.

No utilizar un campo de saldo editable como fuente principal de información.

Los estados de cuenta deben derivarse de:

- Obligaciones.
- Cuotas.
- Liquidaciones.
- Pagos.
- Recargos.
- Bonificaciones.
- Ajustes.
- Reversiones.
- Devoluciones.

Los movimientos confirmados no deben eliminarse.

Las correcciones deben realizarse mediante movimientos autorizados.

Cada operación debe registrar:

- Usuario.
- Fecha.
- Importe.
- Concepto.
- Referencia.
- Medio de pago.
- Cuenta financiera.
- Comprobante.
- Entidad relacionada.

El saldo grupal debe coincidir con la suma de los estados de cuenta individuales.

Las cobranzas deben actualizar el estado de cuenta y la caja correspondiente sin duplicar movimientos.

Utilizar tipos monetarios precisos y transacciones atómicas.

# 11. DISEÑO Y EXPERIENCIA DE USUARIO

Quiero que rediseñes y consolides el panel administrativo con una estética profesional, minimalista y moderna.

La referencia conceptual es la claridad de Apple aplicada a un sistema ERP.

Priorizar el uso diario desde computadoras.

## Barra lateral

- Compacta.
- Clara.
- Organizada por módulos.
- Colapsable.
- Sin secciones repetidas.
- Con submenús únicamente cuando sean necesarios.

## Barra superior

- Selector de unidad de negocio.
- Buscador global.
- Notificaciones.
- Acciones rápidas.
- Usuario activo.
- Acceso a configuraciones según permisos.

## Pantallas principales

- Títulos claros.
- Acciones principales visibles.
- Filtros consistentes.
- Tablas profesionales.
- Paginación.
- Búsqueda.
- Estados visuales.
- Pestañas internas.
- Formularios organizados.

## Diseño general

- Tipografía consistente.
- Espaciados uniformes.
- Componentes reutilizables.
- Fondos limpios.
- Bordes sutiles.
- Jerarquía visual.
- Colores de estado coherentes.
- Identidad visual de El Ángel Azul.

Evitar:

- Exceso de tarjetas.
- Exceso de colores.
- Gradientes innecesarios.
- Pantallas saturadas.
- Botones repetidos.
- Menús interminables.
- Formularios duplicados.
- Interfaces genéricas.
- Funcionalidades sin conexión real.

No quiero que simplemente cambies los colores o estilos.

Quiero una reorganización real de la arquitectura de información, navegación y experiencia de usuario.

# 12. NAVEGACIÓN SEGÚN EL ROL

Cada empleado debe visualizar únicamente los módulos necesarios para su trabajo.

## Vendedor

- Comercial.
- Colegios.
- Reuniones.
- Propuestas.
- Contratos asignados.
- Precios autorizados.

## Atención al Cliente

- Pasajeros.
- Inscripciones.
- Fichas.
- Documentación.
- Consultas.
- Solicitudes.

## Cajero

- Cobranzas.
- Caja.
- Recibos.
- Estados de cuenta autorizados.

## Administración y Contabilidad

- Finanzas.
- Conciliaciones.
- Refinanciaciones.
- Bajas.
- Liberados.
- Devoluciones.
- Reportes.

## Operaciones

- Contingentes.
- Calendario.
- Pasajeros por viaje.
- Transporte.
- Hotelería.
- Coordinadores.

## Gerencia

- Acceso general.
- Reportes.
- Autorizaciones.
- Supervisión.
- Configuración comercial.

## Administrador

- Acceso técnico.
- Usuarios.
- Permisos.
- Configuraciones.
- Auditoría.
- Integraciones.

Los permisos deben validarse también en el backend.

No alcanza con ocultar elementos de navegación.

# 13. PORTAL DEL TUTOR

Mantener y completar un portal privado optimizado para celulares.

El tutor debe poder:

- Inscribir a su hijo.
- Consultar el viaje.
- Consultar su contrato.
- Consultar el plan de financiación.
- Ver cuotas.
- Ver vencimientos.
- Consultar estado de cuenta.
- Descargar recibos.
- Descargar chequera.
- Enviar comprobantes de transferencia.
- Adjuntar documentación.
- Consultar solicitudes.
- Recibir información.

Si tiene varios hijos registrados, debe poder administrarlos desde una misma cuenta.

Nunca permitir acceso a información de otros pasajeros.

# 14. AUTOMATIZACIONES

Implementar automatizaciones para:

- Numeración.
- Generación de contratos.
- Fichas de adhesión.
- Generación de cuotas.
- Chequeras.
- Vencimientos.
- Recargos.
- Morosidad.
- Estados financieros.
- Cobranzas.
- Liberados.
- Alertas.
- Documentación pendiente.
- Control previo al viaje.
- Reportes.

Las automatizaciones deben ser auditables, idempotentes y configurables.

No generar duplicados cuando una tarea se ejecuta más de una vez.

No enviar comunicaciones reales ni activar cancelaciones automáticas sensibles sin validar las condiciones correspondientes.

# 15. DOCUMENTACIÓN PERMANENTE Y MEMORIA DEL PROYECTO

Este punto es obligatorio.

Estoy detectando que durante el desarrollo se están olvidando instrucciones anteriores y perdiendo contexto.

No quiero depender de que recuerdes toda la conversación.

Creá o actualizá los siguientes archivos dentro del repositorio:

## AGENTS.md

Debe contener:

- Objetivo general.
- Contexto del negocio.
- Instrucciones permanentes.
- Restricciones.
- Forma de trabajo.
- Referencias a la documentación.
- Obligación de revisar el progreso antes de continuar.

## docs/OBJETIVO-MAESTRO.md

Debe contener el alcance completo del proyecto.

## docs/REGLAS-DE-NEGOCIO.md

Debe contener todas las reglas confirmadas, ejemplos históricos, excepciones y reglas pendientes.

## docs/ARQUITECTURA.md

Debe contener la arquitectura técnica y funcional.

## docs/ESTRUCTURA-PANEL.md

Debe contener la navegación definitiva, módulos, submódulos, pestañas y permisos.

## docs/FLUJOS-OPERATIVOS.md

Debe contener los procesos reales de cada departamento.

## docs/MODELO-DE-DATOS.md

Debe contener entidades, relaciones, restricciones y fuentes de verdad.

## docs/PROGRESO.md

Debe contener:

- Objetivo actual.
- Fase actual.
- Tareas completadas.
- Tareas pendientes.
- Tareas en ejecución.
- Archivos modificados.
- Pruebas realizadas.
- Errores.
- Bloqueos.
- Próxima tarea.
- Porcentaje de avance basado en tareas verificables.

## docs/DECISIONES-PENDIENTES.md

Debe contener todas las reglas comerciales, financieras y operativas que todavía requieren confirmación.

## docs/CRITERIOS-DE-ACEPTACION.md

Debe contener las condiciones verificables necesarias para considerar terminado el sistema.

Si ya existen archivos equivalentes, actualizalos y unificalos.

No generes documentación duplicada.

Antes de comenzar cualquier nueva sesión o tarea, revisá estos archivos.

Después de cada etapa, actualizalos.

Si se reinicia el contexto, utilizá esta documentación para continuar sin perder instrucciones.

# 16. OBJETIVO ÚNICO DE EJECUCIÓN

Establecé como objetivo principal de trabajo:

FINALIZAR EL SISTEMA INTEGRAL DE EL ÁNGEL AZUL, REORGANIZANDO EL PANEL ADMINISTRATIVO, CONSOLIDANDO FUNCIONALIDADES DUPLICADAS, INTEGRANDO TODOS LOS MÓDULOS Y VERIFICANDO EL FUNCIONAMIENTO COMPLETO DE LOS PROCESOS EMPRESARIALES.

No reemplaces este objetivo por tareas pequeñas.

Las tareas pequeñas son pasos internos necesarios para completar el objetivo general.

No consideres finalizado el objetivo porque terminaste una pantalla, un módulo, una migración o una prueba.

# 17. PLAN DE EJECUCIÓN CONTINUA

Organizá el desarrollo en fases.

## Fase 1 — Consolidación

- Revisar arquitectura existente.
- Revisar funcionalidades duplicadas.
- Revisar PR pendientes.
- Identificar fuentes de verdad.
- Consolidar componentes.
- Reorganizar rutas.
- Actualizar documentación.

## Fase 2 — Panel administrativo

- Selector de unidad de negocio.
- Navegación.
- Permisos.
- Dashboard.
- Fichas centralizadas.
- Diseño consistente.
- Eliminación segura de redundancias.

## Fase 3 — Núcleo estudiantil

- Productos.
- Colegios.
- Contratos.
- Suscriptores.
- Numeración.
- Inscripciones.
- Pasajeros.
- Adhesiones.

## Fase 4 — Finanzas

- Precios.
- Financiaciones.
- Cuotas.
- Chequeras.
- Cobranzas.
- Estados de cuenta.
- Transferencias.
- Caja.

## Fase 5 — Administración avanzada

- Morosidad.
- Refinanciaciones.
- Bajas.
- Devoluciones.
- Liberados.
- Conciliaciones.
- Auditoría.

## Fase 6 — Portal y operaciones

- Portal del tutor.
- Documentación.
- Calendario.
- Contingentes.
- Transporte.
- Hotelería.
- Coordinadores.
- Control previo al viaje.

## Fase 7 — Migración y validación

- Importación histórica.
- Validación de registros.
- Conciliación financiera.
- Pruebas integrales.
- Seguridad.
- Rendimiento.

## Fase 8 — Auditoría final

- Revisar todo el sistema.
- Detectar funcionalidades faltantes.
- Corregir errores.
- Eliminar redundancias restantes.
- Verificar diseño.
- Verificar permisos.
- Verificar integridad financiera.
- Actualizar documentación.
- Preparar el sistema para validación operativa.

Si una fase ya está implementada, verificá su funcionamiento y continuá.

No reconstruyas innecesariamente lo que ya funciona.

# 18. MODO DE TRABAJO AUTÓNOMO

Tenés autorización para avanzar autónomamente en todas las tareas de desarrollo seguras y reversibles.

No quiero tener que decirte constantemente:

- Avanzá.
- Continuá.
- Seguí.
- Hacé la siguiente fase.
- Terminá el módulo.
- Revisá lo que falta.

Continuar debe ser tu comportamiento predeterminado.

Ejecutá este ciclo de manera continua:

1. Leer el objetivo maestro.
2. Leer el progreso actual.
3. Identificar la siguiente tarea pendiente.
4. Analizar sus dependencias.
5. Implementar.
6. Integrar.
7. Ejecutar pruebas.
8. Corregir errores.
9. Verificar el resultado.
10. Actualizar la documentación.
11. Continuar automáticamente.

No finalices la ejecución después de cada etapa.

No solicites aprobación para decisiones técnicas menores.

No me entregues únicamente planes.

No me preguntes si quiero que continúes.

Si encontrás un bloqueo puntual, documentalo y avanzá con las demás tareas independientes.

Si una regla comercial no está confirmada, prepará una configuración y dejá pendiente su valor definitivo.

No inventes condiciones financieras.

# 19. LÍMITES DE AUTONOMÍA

Solicitá mi intervención únicamente cuando sea estrictamente necesaria para:

- Obtener credenciales faltantes.
- Realizar acciones irreversibles.
- Modificar datos reales sensibles.
- Ejecutar migraciones destructivas.
- Aplicar reglas financieras no confirmadas.
- Alterar contratos firmados.
- Desplegar en producción.
- Resolver una decisión empresarial indispensable.

No utilices estas restricciones como excusa para detener otras tareas que pueden continuar.

No desactives protecciones de seguridad ni eludas permisos del entorno.

# 20. PRUEBAS OBLIGATORIAS

Verificá todos los procesos críticos utilizando datos ficticios.

Como mínimo:

- Creación de colegios.
- Creación de productos.
- Creación de contratos.
- Dos suscriptores.
- Numeración sin duplicados.
- Inscripción presencial.
- Inscripción online.
- Aprobación atómica.
- Creación de pasajeros.
- Creación de cuentas.
- Financiaciones.
- Cuotas.
- Vencimientos.
- Recargos.
- Chequeras.
- Cobranzas.
- Transferencias.
- Recibos.
- Estados de cuenta.
- Consolidación grupal.
- Apertura de caja.
- Cierre.
- Arqueo.
- Refinanciaciones.
- Bajas.
- Liberados.
- Permisos.
- Portal del tutor.
- Operaciones.
- Auditoría.

Verificá también que dos empleados no puedan generar números duplicados ni aprobar dos veces la misma ficha.

Comprobá que modificar un producto o precio no altere retroactivamente contratos firmados.

No marques una funcionalidad como completada únicamente porque compila.

Debe funcionar desde la interfaz, el backend y la base de datos.

# 21. CONDICIÓN DE FINALIZACIÓN

El objetivo solamente puede considerarse completado cuando:

- El panel administrativo esté reorganizado.
- Turismo y Estudiantil estén correctamente diferenciados.
- La navegación sea clara.
- Los módulos no estén duplicados.
- Las funcionalidades existentes estén integradas.
- Los contratos funcionen.
- Las inscripciones funcionen.
- Los pasajeros estén correctamente vinculados.
- Las financiaciones y cuotas funcionen.
- Las cobranzas funcionen.
- Los estados de cuenta sean consistentes.
- Caja funcione.
- Los procesos administrativos estén integrados.
- El portal del tutor funcione.
- Operaciones esté conectado.
- Los permisos sean correctos.
- Las pruebas críticas estén aprobadas.
- La documentación esté actualizada.
- Los errores críticos estén corregidos.
- Las reglas pendientes estén claramente documentadas.
- No queden funcionalidades simuladas presentadas como terminadas.

Si existen bloqueos externos, diferenciar claramente lo implementado, lo verificado y lo pendiente.

No declares que el sistema está listo para producción si todavía requiere validación empresarial, migración histórica o pruebas de seguridad.

# 22. INSTRUCCIÓN FINAL

Guardá estas instrucciones como documentación permanente del proyecto.

Integralas con el prompt maestro anterior y con toda la información que ya te proporcioné sobre El Ángel Azul.

No descartes requisitos anteriores que no estén repetidos textualmente en este documento.

Si encontrás contradicciones, registralas y resolvelas según la documentación disponible o dejalas pendientes de confirmación.

Retomá desde el estado actual.

Reorganizá el panel administrativo.

Consolidá las funcionalidades repetidas.

Completá las funcionalidades faltantes.

Integrá todos los módulos.

Ejecutá las pruebas.

Corregí los errores.

Actualizá la documentación.

Continuá automáticamente hasta finalizar el objetivo general.

Si alcanzás un límite real de sesión, contexto o ejecución, guardá el estado exacto del trabajo y la siguiente tarea pendiente para poder retomar inmediatamente.

No vuelvas a preguntarme si quiero que continúes.

La instrucción permanente es continuar hasta completar el proyecto.