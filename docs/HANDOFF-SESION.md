# Handoff – El Ángel Azul (09/12/2026)

Para arrancar una sesión nueva de Claude Code, pegar:
"Leé AGENTS.md, docs/HANDOFF-SESION.md y docs/ARQUITECTURA.md y seguí desde 'Qué falta'."

## Contexto
- Web de viajes estudiantiles y turismo: sitio público, ficha de adhesión online, portal de pasajeros y panel de administración. Repo `Render-audiovisual/el-angel-azul-web` (**público**: nunca commitear `.env`, claves ni datos de familias).
- Node sin framework (`server.js`) + SPA `assets/js/app.js` (~9.500 líneas, no leer entera: `grep -n` y rangos) + Postgres en Supabase.
- Producción: Hostinger con **deploy automático desde `main`**. Mergear a `main` = publicar. El dueño aprueba cada merge y cada migración en Supabase.
- Base de trabajo: `main`. Un paso = una rama = un PR hacia `main`, con el CI en verde (`npm run check` y los e2e).

## Auditoría integral del 08/12/2026 (resumen)
Se auditó `main` con ECC y se corrigió por olas. Informe, plan y reportes por especialidad en la carpeta de auditoría que guardó el dueño (`auditoria-2026-12-08`).
- **Ola 1:** el servidor no se cae con URLs inválidas (JS-1), cookie de dispositivo en el login para que un ataque no bloquee al dueño (SEC-2), la base no tira el proceso y corta consultas colgadas (JS-2, DB-3), `npm run check` en verde sin `EAA_XLSX_PATH`, clave vieja fuera de los docs.
- **Ola 2:** PDF de la ficha precargado, tests de las guardas de dinero, panel de finanzas (bajas, errores, búsqueda), usuarios con nombre propio (migraciones 0079 y 0080), blindaje de la base y de Caja (0081), permisos denegados por defecto y Caja que imputa solo con turno abierto.
- **Ola 3:** URLs públicas reales con SEO por página, `robots.txt` y `sitemap.xml`, rosa `#c42774` y animaciones accesibles.
- **Ola 4:** regla de fecha de cobro configurable (0082), correo y Storage con reintento y límite de tiempo, respuestas no JSON del servidor en el panel, Excel fuera de la carga inicial, portada de 5,4 a 2,4 MB.
- **Ola 5:** limpieza de código muerto y de esta documentación.

## Variables de entorno nuevas
- `EAA_DEVICE_SECRET` (opcional): firma el «dispositivo conocido» del login. Sin ella, cada reinicio obliga a volver a entrar una vez para recuperarlo.
- `PUBLIC_ORIGIN` (recomendada): dominio público para canonical, Open Graph y sitemap, por ejemplo `https://elangelazul.tur.ar`. Sin ella se usa el Host del pedido.
- `EAA_USUARIO_<USUARIO>_PASSWORD`: una por persona con cuenta propia del panel (ver README).

## Migraciones
Hasta 0082. Se aplican a mano en el SQL editor de Supabase, siempre antes de mergear el código que las usa. 0079 a 0082 se aplicaron en la base oficial el 09/12/2026 y se verificaron con consultas al catálogo (triggers de Caja, permisos de `anon` y `authenticated` en cero, FK de vendedores, perfil `atencion_turismo`, tabla `regla_fecha_cobro` con «solo hoy»). Hay 73 tablas, todas con RLS. 0083 (registro de contratos, PR 131) también está aplicada. La siguiente migración libre es 0084.

## Qué falta (en orden)
1. Cargar en Hostinger las contraseñas personales (`EAA_USUARIO_*`), dar de alta las identidades desde Configuración → Usuarios y deshabilitar `agente1`–`agente5` y después `admin`. Faltan los perfiles de Sergio, Maira, Juliana y Maca, y el apellido de Manito.
2. Fijar `PUBLIC_ORIGIN` y, si se quiere, `EAA_DEVICE_SECRET`; después probar el sitemap y el Rich Results Test de Google.
3. Medir con `GET /api/admin/diagnostico-ip` cuántos proxies hay delante en Hostinger y fijar `EAA_PROXY_HOPS`.
4. Imagen de 1200×630 para compartir, y confirmar el teléfono del JSON-LD.
5. Backlog de la auditoría: fuente única del saldo (CR-5), paginación (DB-5, PERF-3, PERF-4), compresión (PERF-5), registro de la suspensión retroactiva al anular un cobro, y revisar los `.json()` sin `.catch` que quedan en módulos menores.

## Arrancar en una máquina nueva
```bash
git clone https://github.com/Render-audiovisual/el-angel-azul-web.git
cd el-angel-azul-web
npm ci            # requiere Node >= 20
npm run check
```
- `.env` no está en el repo: pedirlo al dueño o copiarlo a mano (nunca por chat ni commit). Los tests no lo necesitan: usan PGlite en memoria.
- Servidor local con base en memoria: `npm run dev`.

## Reglas de trabajo
- Un agente = una rama (o un worktree). Nunca `git add .`: agregar archivos por nombre.
- Cada tarea: test que falla, arreglo, `npm run check` en verde, commit.
- Si cambia un JS o CSS que cargan los HTML, subir su `?v=` en todos los HTML que lo referencian (el CDN de Hostinger no revalida).
- Respuestas al dueño: español, cortas.
