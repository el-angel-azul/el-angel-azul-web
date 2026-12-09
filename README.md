# El Ángel Azul Web

Web pública y panel interno de El Ángel Azul.

## Arranque local

```bash
npm install
npm start
```

El servidor escucha en `PORT` o, si no está definido, en `8080`.

## Producción

- Hosting: Hostinger, con despliegue automático desde `main` y una vista previa por cada push.
- Rama desplegada: `main`.
- Entrada: `server.js` mediante `npm start`.
- Base activa: PostgreSQL/Supabase.
- El endpoint `/api/google-sheets` conserva su nombre histórico para no romper
  el frontend, pero con la migración activa opera contra PostgreSQL.

## Variables privadas

```bash
DATABASE_URL=postgresql://...
EAA_POSTGRES_MIGRATION_ENABLED=true
EAA_ADMIN_PASSWORD=...
EAA_AGENTE1_PASSWORD=...
EAA_AGENTE2_PASSWORD=...
EAA_AGENTE3_PASSWORD=...
EAA_AGENTE4_PASSWORD=...
EAA_AGENTE5_PASSWORD=...
NODE_ENV=production
# Proxies de confianza delante del servidor (por defecto 1). Subir a 2 solo si el diagnóstico
# /api/admin/diagnostico-ip muestra la IP de un proxy en vez de la del visitante.
EAA_PROXY_HOPS=1
# Dominio público para canonical, Open Graph y sitemap (por ejemplo https://elangelazul.tur.ar).
# Sin esta variable se usa el Host del pedido, que detrás de un proxy puede no ser el público.
PUBLIC_ORIGIN=
# Secreto largo y aleatorio para firmar el "dispositivo conocido" del login: quien ya entró
# desde ese navegador no queda bloqueado por un ataque de claves malas. Sin esta variable
# funciona igual, pero cada reinicio obliga a volver a entrar una vez para recuperar el dispositivo.
EAA_DEVICE_SECRET=
# Activar juntos después de descargar el certificado CA desde Supabase:
EAA_POSTGRES_TLS_VERIFY_FULL=true
SUPABASE_DB_CA_CERT="-----BEGIN CERTIFICATE-----\\n...\\n-----END CERTIFICATE-----"
# Correo de la ficha (Resend). Sin estas variables las fichas se guardan igual
# y quedan con email_estado = sin_configurar.
RESEND_API_KEY=...
EAA_EMAIL_FROM="El Ángel Azul <fichas@DOMINIO-VERIFICADO>"
EAA_EMAIL_COPIA=agencia@DOMINIO   # opcional, copia oculta
# Firma de la ficha en Supabase Storage (bucket privado "fichas", migración 0005).
# Sin estas dos variables la firma sigue guardándose como data URL en la base.
SUPABASE_URL=https://<proyecto>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=...   # solo servidor; nunca en el frontend
```

El correo necesita el dominio de la agencia verificado en Resend (registros DNS).
Hoy `elangelazul.tur.ar` no tiene DNS operativos: ver
`docs/superpowers/specs/2026-09-15-ficha-adhesion-design.md` §9.

Al activar el correo, las fichas antiguas marcadas `sin_configurar` no se
mandan automáticamente. El arranque solo recupera fichas pendientes de las
últimas 23 horas y sin envío confirmado, dentro de la ventana idempotente del
proveedor. Las anteriores o con error se revisan y reenvían explícitamente
desde el administrador. Nunca activar el servicio para reenviar datos de
prueba a destinatarios ficticios. Cada pedido de correo tiene un límite de 15
segundos; si falla, la ficha permanece guardada y el error se muestra en admin.

Hostinger define `PORT` automáticamente. No configurar variables de Google
Sheets: el adaptador legado se conserva temporalmente como rollback, pero no es
la fuente activa de producción.

Nunca subir a Git ni compartir por chat `DATABASE_URL`, contraseñas, archivos
`.env` o credenciales de servicios.

La conexión exige verificar el certificado TLS por defecto. Si la cadena del
proveedor necesita una CA propia, descargala de Database > SSL Configuration
en Supabase y cargala únicamente como `SUPABASE_DB_CA_CERT` en Hostinger.
`EAA_POSTGRES_TLS_VERIFY_FULL=true` es compatible; `false` se rechaza.
Las opciones SSL de la URL no pueden desactivar la verificación. Antes de
publicar, el administrador debe validar la conexión desde el hosting; no se
probó contra la base oficial en esta revisión.

## Base de datos

`GRUPOS`, `CONTRATOS`, `PASAJEROS`, `FICHAS_ADHESION`, `FICHAS_TUTOR`,
`PLANES_PAGO`, `COLEGIOS` y `TURISMO` operan sobre PostgreSQL. El esquema vive en
`supabase/migrations/` (la ficha v2 es `0003_ficha_adhesion_v2.sql`: colegios
administrables, planes de pago por contrato, fichas de tutor y obligatorios
exigidos en la propia base).

Chequeo de conexión:

```bash
node --env-file=.env scripts/db-check.js
```

### Fichas de adhesión

- Al iniciar la inscripción se elige **Pasajero (PAX)** o **Tutor**.
- PAX: `POST /api/public/fichas` (una ficha por pedido). Tutor:
  `POST /api/public/fichas-tutor`. La pantalla de éxito se muestra solo con
  respuesta `201`; si falla, los datos cargados se conservan.
- Las reglas de validación viven en `assets/js/modules/ficha-validation.js` y
  las usan el formulario y el servidor (CUIL con dígito verificador, email,
  domicilio, grado/división, plan del contrato).
- Colegio de la lista (`GET /api/public/colegios`) o "Mi colegio no está";
  contrato y planes por coincidencia exacta (`GET /api/public/inscripcion-context`).
- Localidades sugeridas con la API oficial Georef (`apis.datos.gob.ar`).
- PDF generado en el servidor: `GET /api/admin/fichas/:id/pdf` (con sesión).
- Correo automático al tutor con el PDF adjunto; reenvío desde el admin con
  `POST /api/admin/fichas/:id/reenviar-correo`. Estados: `pendiente`,
  `enviado`, `error`, `sin_configurar`.
- Las actualizaciones del panel quedan registradas en `eventos_administrativos`.

### Límites de envío

- Fichas públicas: 50 por hora por IP.
- API general: 480 solicitudes cada 15 minutos por IP.
- El flujo fue probado con 30 envíos simultáneos.

## Usuarios internos

Cada persona usa su propia cuenta. Los perfiles confirmados el 08/12/2026 son:

| Usuario | Nombre | Perfil |
|---|---|---|
| hugo | Hugo Sanchez | Administrador |
| elena | Elena Ojeda | Administrador |
| fernando | Fernando Lacuanza | Administrador |
| guille | Guille Gilbert | Administrador |
| manito | Manito (apellido pendiente) | Administrador |
| maira | Maira Cubilla | Atención |
| maca | Maca Viesca | Atención |
| juliana | Juliana Gargano | Atención y Turismo |
| sergio | Sergio Denis | Atención y Turismo |

Mano y Manito son la misma persona; Denise corresponde a Sergio Denis.
Los administradores tienen el mismo rango de acceso total. Atención y Turismo
combina la atención estudiantil con catálogo, consultas, reservas y proveedores;
no habilita Caja, Configuración ni la eliminación de registros.
No se implementa la Caja de Hugo, pendiente de sus planillas.

**Alta:** un administrador entra a Configuración → Usuarios → Nueva cuenta,
indica usuario permanente, nombre y perfil. La clave se carga exclusivamente
en Hostinger mediante `EAA_USUARIO_<USUARIO>_PASSWORD`; nunca en el panel,
la base, archivos ni el repositorio. Sin esa variable no puede iniciar sesión.
El perfil Administrador solo lo asigna otro administrador. Las altas, cambios
de perfil y deshabilitaciones quedan en `eventos_administrativos`.

**Puesta en producción, solo con autorización:**

1. Aplicar 0079 y 0080 antes de integrar a main (Hostinger publica main automáticamente).
2. El administrador carga las variables de las cuentas personales en Hostinger.
3. Integrar el PR y comprobar el despliegue.
4. Crear las identidades desde Configuración → Usuarios y comprobar cada acceso.
5. Deshabilitar agente1–agente5 y después admin, sin borrarlos. Para retirar
   admin debe existir otro administrador activo con clave configurada. La
   aplicación también impide deshabilitar o degradar al último administrador
   disponible. Guardar cambios cierra las sesiones de la cuenta modificada.

El dueño confirmó que admin no quedará como emergencia. Hasta completar el
reemplazo se conserva para evitar el bloqueo del equipo. Las variables antiguas
`EAA_*_USERS` y `EAA_AGENTE*_PASSWORD` siguen siendo compatibles; retirarlas
requiere el corte confirmado y otro PR. No modificar identidades ni actividades
históricas: una oportunidad antigua conserva su vendedor aunque esté inactivo.
Las nuevas asignaciones solo aceptan cuentas activas y muestran sus nombres.

## Rutas principales

```text
/
/#/turismo
/#/inscripcion
/#/inscripcion/tutor
/#/admin
/#/admin/fichas
/#/admin/grupos
/#/admin/pasajeros
/#/admin/pagos
/#/admin/turismo
/#/admin/configuracion
```

Las rutas físicas bajo `/admin/` siguen disponibles. Las rutas con hash se
reconocen como entradas privadas y cargan los datos autenticados.

## Pruebas

```bash
npm test
node --check server.js
node --check assets/js/app.js
```

Para ejecutar localmente el mismo control que usa GitHub Actions:

```bash
npm run check
```

## Caché

HTML, CSS, JavaScript y JSON se sirven con revalidación obligatoria. Así, un
deploy nuevo no depende de cambiar manualmente el sufijo `?v=` para que el
navegador reciba la versión actual.

## Importar el Padrón de colegios

El Padrón Oficial de Establecimientos Educativos se baja de
argentina.gob.ar (Ministerio de Educación → Padrón Oficial). Se importan los
establecimientos comunes con primario o secundario de Corrientes y Misiones
(`--provincias=` cambia la lista), con el CUE como `codigo_oficial`.

```bash
node scripts/import-padron-colegios.js padron.xlsx            # solo lee el archivo
DATABASE_URL=... node scripts/import-padron-colegios.js padron.xlsx            # simula y revierte
DATABASE_URL=... node scripts/import-padron-colegios.js padron.xlsx --aplicar  # guarda
```

Reglas: el código oficial manda; un colegio cargado a mano con el mismo nombre
se vincula en vez de duplicarse; si el nombre ya existe con otro código se agrega
la localidad; reimportar no pisa nombres editados ni reactiva colegios dados de baja.
Aplicar en producción solo con OK del dueño.

## Probar el circuito completo en local

```bash
npm ci
PORT=0 npm run dev -- --libre --nucleo --mora
```

Abrí la dirección que imprime el servidor y agregale `/admin/` para entrar
al panel. También podés iniciar la demo con `npm run dev` para probar la
pantalla de ingreso con la cuenta local de prueba. La demo usa datos
ficticios y archivos en memoria. Al reiniciarla, vuelve a la semilla inicial.

Para revisar los permisos de un puesto, iniciá otra demo con
`PORT=0 npm run dev -- --perfil=caja --nucleo --mora`. Los perfiles
disponibles son `admin`, `atencion`, `caja`, `vendedor`, `operaciones`
y `agencia`. Se abre una sesión ficticia con los permisos del puesto elegido.

- En **Atención**, buscá el contrato **66727**. Mateo permite recorrer
  la adhesión, la aprobación y la cuenta individual.
- En **Caja**, abrí un turno. Bruno permite comprobar el cobro de deuda
  vencida y la rehabilitación. En el cierre, compará el efectivo contado
  con el esperado por moneda.
- Para probar la imputación y la conciliación de una transferencia,
  agregá `--cartera` al iniciar la demo. En **Pagos → Cartera**, buscá
  **LOCAL-001** y abrí **Sin imputar**. Desde la chequera, elegí
  **Imputar en Caja** y asigná el cobro ficticio de $25 a una cuota.
  En **Últimos cobros**, abrí ese movimiento y elegí **Ver conciliación
  bancaria**. Podés registrar una cuenta y referencia ficticias,
  la fecha de acreditación, moneda ARS e importe $25. Volvé a la
  chequera con **Ver ficha del pasajero** para consultar la acreditación.
- En **Mi viaje**, usá un acceso individual de la demo para consultar la
  chequera y descargar el comprobante del mismo pasajero.
- En **Pasajeros**, filtrá el listado y descargá el Excel. Incluye el contrato
  individual, el número de cliente y los datos complementarios de su
  adhesión aprobada cuando existe un vínculo confirmado.

La [matriz de aceptación](docs/CRITERIOS-DE-ACEPTACION.md) enlaza las
pruebas de cada recorrido. Las reglas de negocio que requieren validación y
los datos que debe aportar la empresa figuran en
[Decisiones pendientes](docs/DECISIONES-PENDIENTES.md).
