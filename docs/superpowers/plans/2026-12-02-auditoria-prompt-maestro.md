# Auditoría inicial del sistema estudiantil

## Base revisada

La referencia es `origin/main` disponible localmente, commit `002580b` (PR #81), y la rama de Atención en el workspace. Esta auditoría es de código y migraciones, no un inventario de datos en producción.

| Área | Base aprovechable | Brecha para el recorrido maestro |
|---|---|---|
| Comercial | Colegios, grupos, contratos, viajes y enlaces por contrato | Reuniones, propuestas, cartera de vendedores y estados comerciales |
| Contratos | Relación colegio–grupo–viaje, código de contrato, planes y documentos privados | Producto estudiantil versionado, dos suscriptores grupales, copia congelada de condiciones, numeraciones históricas y adhesión individual identificable |
| Pasajeros | Identidad, tutor, ficha firmada, portal privado y ficha médica | Cerrar la aprobación en una transacción. Atención ya lo propone en #79/#80, todavía fuera de esta base |
| Finanzas | Planes configurables, cuenta confirmada, cuotas, pagos manuales, anulaciones e imputación | Chequera, estado grupal conciliable, tesorería, transferencias pendientes, recargos, bajas, refinanciación y liberados |
| Operaciones | Promociones y contingentes, requisitos documentales y avisos | Responsables operativos, listados, transporte y control previo sin mezclar deuda con permisos clínicos |
| Accesos | Sesión interna admin/agencia, sesión independiente del portal, bitácora | Matriz granular por sector y operación. Las cuentas de Atención propuestas requieren integrar y configurar su rol |

El stack vigente es Node con `server.js` y frontend en `assets/js/app.js`, servicios en `lib/`, PostgreSQL y almacenamiento privado en Supabase. Se prueba con PGlite y datos ficticios. Mantener autenticación, IDs internos y adaptadores existentes. Los códigos de negocio complementan los UUID.

## Dependencias y entregas

1. Identidad comercial y contratos. Inventariar códigos históricos, definir alcance del correlativo y asociar producto, grupo y dos suscriptores. Congelar versiones de condiciones al firmar. Preparar conciliación de las ramas de Atención con el panel nuevo antes de duplicar flujos.
2. Adhesión y cuenta. Vincular la ficha preservando firma, asignar número individual y confirmar el plan del contrato en la misma operación. Mostrar cuotas e importes de la cuenta ya confirmada. Revisar primero cómo el historial identifica clientes y adhesiones.
3. Finanzas. Preparar consulta grupal trazable a pagos e imputaciones individuales. Incorporar Caja, apertura, arqueo, reversión y conciliación como movimientos auditados. Versionar reglas financieras por contrato.
4. Portal y operaciones. Mostrar los mismos vencimientos y comprobantes, ampliar requisitos y contingentes, definir qué personal puede consultar cada dato.
5. Migración y entrega. Previsualizar importaciones, listar duplicados y errores, conciliar totales con fuentes históricas y aprobar antes de escribir en producción.

## Decisiones pendientes y fuentes

- Numeración. 35324, 51826 y 66727 son ejemplos del brief. El Excel debe confirmar secuencia global frente a secuencia por temporada y cómo identificar clientes ya existentes. Reservar correlativos solo cuando se confirme la regla.
- Mora. La conversación acordó diez días hábiles, feriados excluidos, sin recargo y rehabilitación por Caja tras cancelar vencidas. El prompt menciona dos meses y un segundo vencimiento con recargo. Confirmar alcance y vigencia por contrato antes de activar suspensiones. Separar pago recibido de cuota imputada.
- Liberados. El brief reporta 1 cada 100 versus 1 cada 10 en un contrato histórico. Mantener ambas cifras como antecedentes pendientes.
- Bajas y devoluciones. Falta confirmar porcentajes, fórmulas, excepciones y registro del visto bueno del dueño. La seña figura como exigible en una referencia y como cero en un ejemplo.
- Faltan para contraste directo el contrato 51826 Belgrano, la chequera, los dos Excel, la nota de cancelación y las imágenes operativas citadas. No aparecieron con sus nombres identificables en el workspace ni en Descargas. El prompt documenta sus conclusiones, pero esta auditoría no las valida como si hubiera leído los originales.

## Criterios para iniciar implementación operativa

Probar con datos ficticios el camino contrato–adhesión–cuotas–cobro–saldo. Comprobar creaciones simultáneas, reintentos sin duplicados, reversión sin borrar historial, separación de tutor/Atención/Caja, y concordancia entre el saldo individual y los totales grupales. Un contrato anterior conserva sus condiciones al editar el producto. Un dato incompleto o una regla sin aprobar debe dejar claro el estado pendiente.
