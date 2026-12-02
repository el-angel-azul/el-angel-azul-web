# Núcleo estudiantil

## Integración inicial

Se integraron en la rama de desarrollo las bases de los PR #79 (servidor) y #80 (interfaz) con el panel simplificado y la ficha médica de main. El único conflicto fue documental. La ficha médica conserva 0018, Atención 0019 y los identificadores usan 0020. Atención tiene rutas propias con control de sesión y de rol. Los permisos del panel general y portal conservan sus rutas.

Los PR de Atención reutilizan una ficha firmada, validan contrato, colegio, plan y estado, y crean pasajero, vínculo con su tutor, cuenta y cuotas en una transacción. Antes de este cambio no generaban un contrato individual ni un número de cliente. La aprobación de Atención es la entrada que incorpora los nuevos identificadores. Queda por consolidar el acceso antiguo del administrador para que use la misma operación.

## Modelo y reglas

La migración agrega un registro de cliente por persona y un contrato individual por ficha y pasajero, con número único y referencia al contrato grupal. Un contador de cliente independiente y otro por contrato avanzan en la transacción de aprobación. La configuración es optativa por contrato para conservar el flujo histórico. Los contratos habilitados requieren un contador de cliente al asignar el primer número. Los números emitidos se guardan aparte del código grupal para que una edición posterior no los cambie. No hay valores iniciales, importación histórica ni asignación retroactiva. Atención solo consulta los números.

Los dos meses y los $20.000 son referencias actuales configurables. Primer vencimiento, segundo vencimiento, gracia, recargo, mora, pérdida de plan y cancelación son conceptos distintos. El umbral de liberados varía por contrato. La refinanciación conserva el plan anterior y sus pagos. Las bajas esperan cláusulas validadas para calcular importes y las fechas esperan la tabla de correspondencia. Todavía no se ejecutan estas reglas.

## Verificación y avance

La prueba HTTP de Atención usa un contrato ficticio 66727, aprueba dos veces en simultáneo y comprueba que el pasajero conserve 66727-01 y el cliente 43187 junto con sus cuotas. También verifica rechazo por permisos y reversión ante condiciones desactualizadas. Falta ampliar al escenario de Villa Carlos Paz con las tres financiaciones, suscriptores, los dos vencimientos, recibos y estado grupal, además de comprobar el recorrido nuevo en navegador.
