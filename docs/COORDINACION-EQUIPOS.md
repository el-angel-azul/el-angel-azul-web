# Coordinación entre equipos

Registro compartido del desarrollo en paralelo. Cada equipo edita solo su
columna o sus filas. Si un cambio afecta al otro equipo, se anota en
«Cambios que afectan al otro equipo» antes de mergear.

## Equipos y alcance

| Equipo | Persona / agente | Alcance principal | Progreso |
|---|---|---|---|
| A | Agustín / Codex | Núcleo contractual, administrativo y financiero: contratos, suscriptores, numeración, adhesiones, pasajeros, financiación, cuotas, chequeras, cobranzas, caja, conciliación, mora, refinanciación, bajas, liberados, migración financiera | [PROGRESO-CODEX.md](PROGRESO-CODEX.md) |
| B | Franco / Claude Code | Panel, menú y navegación, unidades de negocio, dashboard, comercial (colegios, reuniones, vendedores, oportunidades, propuestas, productos), destinos y temporadas, turismo tradicional, operaciones (calendario, contingentes, transporte, hotelería, coordinadores, itinerarios, documentación, control previo, cierre), portal del tutor, reportes, buscador global, diseño y pruebas de navegador | [PROGRESO-CLAUDE.md](PROGRESO-CLAUDE.md) |

Compartido, con responsable por archivo antes de tocarlo: base de datos,
autenticación, usuarios, roles y permisos, configuración, auditoría,
servicios y componentes comunes, contratos de API, automatizaciones,
seguridad, integración y pruebas integrales.

## Bloqueos abiertos

| Fecha | Equipo | Bloqueo | Necesita |
|---|---|---|---|
| 04/12 | B | La matriz de 251 funcionalidades (`docs/AUDITORIA-MATRIZ.md`, `docs/AUDITORIA-INTEGRAL-ESTADO-ACTUAL.md`, `docs/TAREAS-AUDITORIA.md`), la migración 0052, el cierre del viaje y el grupo ficticio completo no están en ninguna rama publicada | Que A publique su rama de trabajo para asignar responsable a cada funcionalidad. Mientras tanto B toma solo tareas de su alcance sin migraciones |

## Ramas y PR activos

| Equipo | Rama | PR | Contenido |
|---|---|---|---|
| B | `fran/e2e-suites-rotas` | #83 | Arregla las 5 suites de navegador rotas en main (22/22) |
| B | `fran/panel-comercial-operaciones` | — | Trabajo del equipo B. Parte de la rama del #83 |
| A | `codex/nucleo-contractual-financiero` | — | Propuesta; a confirmar por A |

## Migraciones reservadas

Última migración publicada en main: `0051_reservas_y_proveedores_turismo.sql`.

| Número | Equipo | Tema | Estado |
|---|---|---|---|
| 0052 | A | Sin publicar (mencionada en el plan de desarrollo paralelo) | Reservada por A |
| 0053 | B | Lista autorizada de cada salida (`autorizaciones_lista_contingente`) | Reservada por B; a confirmar con A antes de mergear |
| 0054 | B | Consultas del Turismo Tradicional (`consultas_turismo`) | Reservada por B; a confirmar con A antes de mergear |

B reserva números en esta tabla antes de crear una migración y no usa uno
ya anotado.

## Archivos compartidos y responsable

| Archivo | Responsable principal | Regla |
|---|---|---|
| `server.js` | Compartido | Agregar rutas en bloques propios; no reordenar ni reformatear rutas del otro equipo |
| `assets/js/app.js` | Compartido | Cambios mínimos; la lógica nueva va en `assets/js/modules/` |
| `supabase/migrations/` | A (financieras y contractuales), B (comercial y operaciones) | Reservar número arriba |
| `lib/academic.js`, `assets/js/modules/academic.js` | B | Operaciones y calendario |
| `assets/js/modules/admin-navigation.js` | B | Menú y unidades |
| `lib/student-*.js`, `lib/cash-register.js`, `lib/payments-ledger.js` | A | B solo consume |
| `scripts/e2e/` | Cada suite pertenece al equipo del módulo que prueba | Al cambiar una interfaz, actualizar su suite en el mismo PR |

## Contratos de integración

B no calcula saldos, mora, liberados ni habilitación financiera: consume lo
que A expone. Mientras A publica sus servicios, B usa los existentes:

| Dato | Servicio actual | Consumido por B en |
|---|---|---|
| Estado de habilitación para viajar | `departureControl` en `lib/academic.js` (lee el estado del pasajero) | Control previo al viaje |
| Saldos y cartera | `/api/admin/...` de cartera (A) | Reportes financieros |

## Cambios que afectan al otro equipo

| Fecha | Equipo | Cambio | Impacto |
|---|---|---|---|
| 04/12 | B | #83: horas del panel con `hourCycle:'h23'` en 8 módulos (incluye Caja y Atención) y guarda en `frontend-regression.test.js` | Formateadores nuevos con `timeStyle` deben fijar `hourCycle` |
| 04/12 | B | #83: suites `caja`, `bajas`, `alta-presencial` actualizadas a la interfaz actual | Al cambiar esas pantallas, actualizar la suite en el mismo PR |
| 04/12 | B | Buscador global en el encabezado del panel: hay un segundo `searchbox` y un segundo botón «Buscar» en todas las pantallas. Se acotaron a `.admin-main` las búsquedas sin nombre de `alta-presencial`, `atencion-mora` y `cuentas` | Nuevas pruebas deben acotar `getByRole('searchbox')` y el botón «Buscar» al contenido |
| 04/12 | B | `GET /api/admin/buscar` se atiende antes de las restricciones por rol y enlaza a Atención (`vista=pasajeros&id=`, `vista=cuenta-grupal&id=`) y Caja (`id=`) | Si A cambia esos parámetros, avisar para actualizar `lib/global-search.js` |
| 04/12 | B | `lib/student-dashboard.js` suma `contratos_por_completar` y `reuniones` a `GET /api/admin/inicio-estudiantil`; los indicadores financieros quedan igual | Si A agrega estados de contrato («pendiente de firmas», etc.), revisar qué cuenta como «por completar» |
| 04/12 | B | Las exportaciones de reportes quedan en `eventos_administrativos` como `reporte/exportar`. La exportación de Pasajeros a Excel se arma en el navegador y no queda registrada | Decidir juntos si Pasajeros pasa a exportarse desde el servidor para registrarla |
| 04/12 | B | `GET /api/admin/auditoria` agrega `resumen` (solo para `reporte/exportar`; `null` en el resto) y la pantalla una columna «Detalle». `admin-role-matrix.test.js` fija el campo nuevo y que sea `null` fuera de las exportaciones | Si A quiere mostrar detalle de otros eventos, ampliar el `case` en `lib/admin-audit.js` sin exponer datos personales |
| 04/12 | B | Menú: Atención ya no ve Cobranzas ni la unidad Tradicional, y Caja ya no ve Pasajeros ni Fichas de adhesión (eran enlaces a módulos que no pueden abrir). `admin-menu-access.test.js` lo controla | Si A habilita a Caja o Atención un módulo nuevo, sumarlo a `adminCanAccessPath` y el test lo verifica solo |
