// URLs públicas reales (SEO-1/2/3/4/7/16/18). Exclusivamente PGlite y datos ficticios.
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test'; process.env.DATABASE_URL = 'pglite-en-memoria'; process.env.EAA_POSTGRES_MIGRATION_ENABLED = 'true';
process.env.EAA_ADMIN_PASSWORD = 'Prueba-rutas-publicas-42';
const db = require('../lib/db');
const { crearPoolLocal } = require('./helpers/pglite-pool');
const { createAppServer } = require('../server');
let pool, server, base, cookie;
async function request(path, { data, session = null, headers = {} } = {}) {
  return fetch(base + path, { method: data ? 'POST' : 'GET', redirect: 'manual', headers: { Origin: base, ...(session ? { Cookie: session } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(data ? { body: JSON.stringify(data) } : {}) });
}
async function save(row) {
  const rows = (await (await request('/api/google-sheets?sheet=TURISMO', { session: cookie })).json()).rows;
  const before = rows.find(item => item.id === row.id);
  const result = await (await request('/api/google-sheets', { session: cookie, data: { sheet: 'TURISMO', rows: [row], expectedVersions: { [row.id]: before ? before._version : null } } })).json();
  assert.equal(result.ok, true, JSON.stringify(result));
}
const paquete = { id: 'paquete-seo', slug: 'cataratas-seo', destino: 'Cataratas', titulo: 'Cataratas & selva ficticia', estado: 'activo', duracion: '4 días', descripcion_corta: 'Salida ficticia para verificar las URLs públicas', precio_desde: '12500', precio_valor: '12500', moneda: 'ARS', categorias: 'nacional', fotos: JSON.stringify([{ url: 'assets/img/turismo/hero/cataratas-iguazu.webp', principal: true }]) };
const malicioso = { ...paquete, id: 'paquete-xss', slug: 'paquete-xss', titulo: '</title><script>alert(1)</script>', descripcion_corta: '"><script>alert(2)</script> y </script><script>alert(3)</script>' };
const borrador = { ...paquete, id: 'paquete-borrador', slug: 'borrador-oculto', titulo: 'Borrador oculto', estado: 'borrador' };

test.before(async () => {
  pool = await crearPoolLocal(); db.__test.setPool(pool);
  server = createAppServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  const login = await request('/api/admin/login', { data: { username: 'admin', password: process.env.EAA_ADMIN_PASSWORD } });
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie').split(';')[0];
  for (const row of [paquete, malicioso, borrador]) await save(row);
});
test.after(async () => { if (server?.listening) await new Promise(resolve => server.close(resolve)); if (pool) await pool.close(); });

const metaContent = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)">`))?.[1];

test('la portada sale con lang es-AR, base, canonical, Open Graph y JSON-LD TravelAgency', async () => {
  const response = await request('/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/, 'conserva los encabezados de seguridad');
  const html = await response.text();
  assert.match(html, /<html lang="es-AR">/);
  assert.match(html, /<base href="\/">/);
  const title = html.match(/<title>([^<]*)<\/title>/)[1];
  assert.ok(title.length <= 60 && /El Ángel Azul/.test(title) && /Corrientes/.test(title), title);
  const description = metaContent(html, 'name', 'description');
  assert.ok(description && description.length <= 155, description);
  assert.match(html, new RegExp(`<link rel="canonical" href="${base}/">`));
  assert.equal(metaContent(html, 'property', 'og:url'), base + '/');
  assert.equal(metaContent(html, 'property', 'og:title'), title);
  assert.match(metaContent(html, 'property', 'og:image'), new RegExp(`^${base}/assets/`));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'TravelAgency');
  assert.equal(ld.address.addressLocality, 'Corrientes');
});

test('cada sección pública tiene su URL real con título y canonical propios', async () => {
  for (const [path, title] of [['/turismo', 'Turismo'], ['/turismo/paquetes', 'Todos los paquetes'], ['/estudiantil', 'Viajes estudiantiles'], ['/estudiantil/primaria-carlos-paz', 'Primaria Carlos Paz'], ['/estudiantil/secundaria-bariloche', 'Secundaria Bariloche'], ['/estudiantil/secundaria-carlos-paz', 'Secundaria Carlos Paz'], ['/nosotros', 'Nosotros'], ['/contacto', 'Contacto']]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.equal(html.match(/<title>([^<]*)<\/title>/)[1], `${title} · El Ángel Azul`, path);
    assert.match(html, new RegExp(`<link rel="canonical" href="${base}${path}">`), path);
    assert.match(html, /<main id="app"/, path + ' sirve la SPA');
  }
  const conBarra = await request('/turismo/');
  assert.equal(conBarra.status, 200);
  assert.match(await conBarra.text(), new RegExp(`<link rel="canonical" href="${base}/turismo">`));
});

test('/turismo/<slug> publicado responde 200 con title, og:title y JSON-LD del paquete', async () => {
  const response = await request('/turismo/' + paquete.slug);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>Cataratas &amp; selva ficticia · El Ángel Azul<\/title>/);
  assert.equal(metaContent(html, 'property', 'og:title'), 'Cataratas &amp; selva ficticia · El Ángel Azul');
  assert.equal(metaContent(html, 'name', 'description'), paquete.descripcion_corta);
  assert.equal(metaContent(html, 'property', 'og:image'), `${base}/assets/img/turismo/hero/cataratas-iguazu.webp`);
  assert.match(html, new RegExp(`<link rel="canonical" href="${base}/turismo/cataratas-seo">`));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'TouristTrip');
  assert.equal(ld.name, paquete.titulo);
  assert.equal(ld.offers.price, '12500');
  assert.equal(ld.offers.priceCurrency, 'ARS');
});

test('un slug inexistente o en borrador da 404 real con el HTML del sitio y noindex', async () => {
  for (const path of ['/turismo/no-existe', '/turismo/' + borrador.slug, '/turismo/%3Cscript%3E']) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.match(response.headers.get('content-type'), /^text\/html/, path);
    const html = await response.text();
    assert.match(html, /<main id="app"/, path);
    assert.match(html, /<meta name="robots" content="noindex">/, path);
    assert.doesNotMatch(html, /<script>/, path);
  }
});

test('un título de paquete con <script> sale escapado en title, meta y JSON-LD', async () => {
  const response = await request('/turismo/' + malicioso.slug);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<\/title><script>/);
  assert.match(html, /<title>&lt;\/title&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt; · El Ángel Azul<\/title>/);
  const ldSource = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(ldSource, /<\/script/i);
  assert.equal(JSON.parse(ldSource).name, malicioso.titulo, 'el JSON-LD sigue siendo JSON válido');
});

test('/robots.txt permite lo público y bloquea /admin y /api', async () => {
  const response = await request('/robots.txt');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/plain; charset=utf-8/);
  const text = await response.text();
  assert.match(text, /^User-agent: \*$/m);
  assert.match(text, /^Disallow: \/admin$/m);
  assert.match(text, /^Disallow: \/api\/$/m);
  assert.match(text, new RegExp(`^Sitemap: ${base}/sitemap.xml$`, 'm'));
});

test('/sitemap.xml lista las rutas públicas y solo los paquetes publicados', async () => {
  const response = await request('/sitemap.xml');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/xml; charset=utf-8/);
  const xml = await response.text();
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1].replace(base, ''));
  for (const path of ['/', '/turismo', '/turismo/paquetes', '/estudiantil', '/nosotros', '/contacto', '/turismo/cataratas-seo', '/turismo/paquete-xss']) assert.ok(locs.includes(path), path);
  assert.ok(!locs.includes('/turismo/borrador-oculto'));
  assert.ok(!locs.some(loc => loc.includes('admin')));
});

test('el panel y la API no cambian: /admin sigue redirigiendo y una ruta desconocida da 404', async () => {
  const anonymous = await request('/admin');
  assert.equal(anonymous.status, 302);
  assert.equal(anonymous.headers.get('location'), '/#/admin');
  const privateEntry = await request('/admin/', { session: cookie });
  assert.equal(privateEntry.status, 200);
  assert.match(await privateEntry.text(), /data-app-entry="admin"/);
  assert.equal((await request('/api/public/paquetes/no-existe')).status, 404);
  assert.equal((await request('/no-existe')).status, 404);
  assert.equal((await request('/index.html')).status, 200);
});

test('el host del pedido se valida antes de usarse como origen canónico', async () => {
  const http = require('node:http');
  const html = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path: '/turismo', headers: { Host: 'evil.test"><script>x</script>' } }, response => {
      let body = ''; response.setEncoding('utf8'); response.on('data', chunk => { body += chunk; }); response.on('end', () => resolve(body));
    }).on('error', reject);
  });
  assert.doesNotMatch(html, /evil\.test/);
  assert.doesNotMatch(html, /<script>x/);
});

test('la SPA reconoce las mismas rutas públicas y el mismo título de portada que el servidor', async () => {
  const fs = require('node:fs'); const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '../assets/js/app.js'), 'utf8');
  const index = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const [, source] = app.match(/const PUBLIC_PAGE_PATTERN = \/(.+)\/;\n/);
  const pattern = new RegExp(source);
  const locs = [...(await (await request('/sitemap.xml')).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1].replace(base, ''));
  for (const loc of locs) assert.ok(pattern.test(loc), loc);
  for (const loc of ['/admin', '/inscripcion', '/mi-viaje', '/portal-pasajeros', '/turismo/a/b']) assert.ok(!pattern.test(loc), loc);
  assert.match(app, new RegExp(`"/": "${index.match(/<title>([^<]*)<\/title>/)[1]}"`));
});

test("PUBLIC_ORIGIN fija el dominio canónico y un slug raro del sitemap se codifica como URL", () => {
  const seo = require("../lib/seo-publico");
  assert.equal(seo.origin("127.0.0.1:8080", false, { PUBLIC_ORIGIN: "https://elangelazul.tur.ar" }), "https://elangelazul.tur.ar");
  assert.equal(seo.origin("sitio.example", true, { PUBLIC_ORIGIN: "javascript:alert(1)" }), "https://sitio.example");
  assert.match(seo.sitemap("https://sitio.example", [{ slug: "año nuevo" }]), /\/turismo\/a%C3%B1o%20nuevo</);
});
