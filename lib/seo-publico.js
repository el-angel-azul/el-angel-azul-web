// SEO de las URLs públicas (auditoría SEO-1/2/3/4/7/18): el servidor entrega
// index.html con title, description, canonical, Open Graph y JSON-LD de cada ruta.
// La SPA pinta el contenido; esto solo arma el <head> que leen buscadores y WhatsApp.
const SITE = 'El Ángel Azul';
const DEFAULT_IMAGE = 'assets/img/home/hero-carousel/bariloche-atardecer-grupo-hero.webp';
// La portada toma title y description de index.html (fuente única).
const PAGES = {
  '/': {},
  '/turismo': { title: 'Turismo', description: 'Escapadas en familia, en pareja o en grupo, con asesoramiento claro antes de reservar y alguien que responde en cada paso.' },
  '/turismo/paquetes': { title: 'Todos los paquetes', description: 'Filtrá por cantidad de personas, tipo de viaje, duración y precio. Elegí el que más te guste y consultanos.' },
  '/estudiantil': { title: 'Viajes estudiantiles', description: 'Propuestas para primaria y secundaria con destinos separados, datos simples y acceso directo a inscripción cuando el grupo ya está decidido.' },
  '/estudiantil/primaria-carlos-paz': { title: 'Primaria Carlos Paz', description: 'Viaje pensado para que el grupo viva una experiencia segura, organizada y acompañada en Carlos Paz.' },
  '/estudiantil/secundaria-bariloche': { title: 'Secundaria Bariloche', description: 'El viaje de egresados a Bariloche presentado con experiencias, actividades y consulta directa.' },
  '/estudiantil/secundaria-carlos-paz': { title: 'Secundaria Carlos Paz', description: 'Una propuesta estudiantil clara y cercana para grupos de secundaria que eligen Carlos Paz.' },
  '/nosotros': { title: 'Nosotros', description: 'Una empresa de viajes enfocada en turismo y experiencias estudiantiles, con atención cercana desde la consulta hasta la inscripción.' },
  '/contacto': { title: 'Contacto', description: 'Escribinos para consultar por paquetes turísticos, viajes estudiantiles, inscripción o disponibilidad.' }
};
const AGENCY = {
  '@type': 'TravelAgency',
  name: SITE,
  telephone: '+54 9 379 433-1380',
  address: { '@type': 'PostalAddress', streetAddress: 'Córdoba 6660', addressLocality: 'Corrientes', addressRegion: 'Corrientes', addressCountry: 'AR' },
  sameAs: ['https://www.instagram.com/elangelazul.estudiantil/', 'https://www.instagram.com/turismoelangelazul/']
};

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// JSON dentro de <script>: sin "<" literal no hay forma de cerrar la etiqueta.
const jsonLd = data => JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const normalizePath = pathname => pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname;
function slugOf(pathname) {
  const path = normalizePath(pathname);
  return !PAGES[path] && /^\/turismo\/[^/]+$/.test(path) ? path.slice('/turismo/'.length) : null;
}
const isPublicRoute = pathname => Boolean(PAGES[normalizePath(pathname)] || slugOf(pathname));

// El dominio público se fija con PUBLIC_ORIGIN (por ejemplo https://elangelazul.tur.ar).
// shortcut: sin esa variable, el canónico sale del Host validado; definirla cuando haya dominio definitivo.
function origin(host, secure, env = process.env) {
  const fixed = /^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i.exec(String(env.PUBLIC_ORIGIN || '').trim());
  if (fixed) return fixed[0].toLowerCase();
  const safeHost = /^(?:[a-z0-9-]+\.)*[a-z0-9-]+(?::\d{1,5})?$/i.test(String(host || '')) ? String(host).toLowerCase() : 'localhost';
  return `${secure ? 'https' : 'http'}://${safeHost}`;
}
function absolute(base, url) {
  const raw = String(url || '');
  if (/^https:\/\//i.test(raw)) return raw;
  return base + '/' + raw.replace(/^\/+/, '');
}
function packageImage(fotos) {
  let list = fotos;
  if (typeof list === 'string') { try { list = JSON.parse(list || '[]'); } catch { list = []; } }
  if (!Array.isArray(list) || !list.length) return DEFAULT_IMAGE;
  return (list.find(photo => photo?.principal) || list[0])?.url || DEFAULT_IMAGE;
}

// packages: lista pública del catálogo, o null si no se pudo consultar.
function page(pathname, base, packages) {
  const path = normalizePath(pathname);
  const canonical = base + path;
  const slug = slugOf(path);
  if (!slug) {
    const info = PAGES[path];
    return { status: 200, title: info.title && `${info.title} · ${SITE}`, description: info.description, canonical, image: absolute(base, DEFAULT_IMAGE),
      ld: path === '/' ? { '@context': 'https://schema.org', ...AGENCY, url: base + '/', logo: base + '/assets/img/logo-completo-azul.svg', image: absolute(base, DEFAULT_IMAGE) } : null };
  }
  if (!packages) return { status: 503, title: `No pudimos abrir este viaje · ${SITE}`, canonical, image: absolute(base, DEFAULT_IMAGE), noindex: true };
  const item = packages.find(row => row.slug === slug);
  if (!item) return { status: 404, title: `Esta página no existe · ${SITE}`, canonical, image: absolute(base, DEFAULT_IMAGE), noindex: true };
  const image = absolute(base, packageImage(item.fotos));
  const description = String(item.descripcion_corta || '').trim().slice(0, 155);
  const price = Number(item.precio_desde);
  const offers = Number.isFinite(price) && price > 0 && ['ARS', 'USD'].includes(item.moneda) ? { '@type': 'Offer', price: String(price), priceCurrency: item.moneda, url: canonical } : undefined;
  return { status: 200, title: `${item.titulo} · ${SITE}`, description, canonical, image,
    ld: { '@context': 'https://schema.org', '@type': 'TouristTrip', name: item.titulo, description, url: canonical, image, provider: { '@type': 'TravelAgency', name: SITE, url: base + '/' }, ...(offers ? { offers } : {}) } };
}

function html(template, meta) {
  const title = meta.title || template.match(/<title>([^<]*)<\/title>/)?.[1] || SITE;
  const description = meta.description ?? template.match(/<meta name="description" content="([^"]*)">/)?.[1] ?? '';
  // meta.title y meta.description vienen sin escapar; los de la plantilla ya son HTML.
  const safeTitle = meta.title ? escapeHtml(title) : title;
  const safeDescription = meta.description !== undefined ? escapeHtml(description) : description;
  const head = [
    meta.noindex ? '<meta name="robots" content="noindex">' : '',
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${SITE}">`,
    '<meta property="og:locale" content="es_AR">',
    `<meta property="og:title" content="${safeTitle}">`,
    `<meta property="og:description" content="${safeDescription}">`,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}">`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    meta.ld ? `<script type="application/ld+json">${jsonLd(meta.ld)}</script>` : ''
  ].filter(Boolean).map(line => '    ' + line).join('\n');
  // Reemplazos con función: un "$&" en un título no se interpreta como patrón.
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${safeTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${safeDescription}">`)
    .replace('</head>', () => head + '\n  </head>');
}

function robots(base) {
  return ['User-agent: *', 'Allow: /', 'Allow: /api/public/catalogo/media/', 'Disallow: /admin', 'Disallow: /api/', '', `Sitemap: ${base}/sitemap.xml`, ''].join('\n');
}

function sitemap(base, packages) {
  const xml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
  const paths = [...Object.keys(PAGES), ...packages.map(row => row.slug).filter(slug => slug && !PAGES['/turismo/' + slug]).map(slug => '/turismo/' + encodeURIComponent(slug))];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths.map(path => `  <url><loc>${xml(base + path)}</loc></url>`).join('\n') + '\n</urlset>\n';
}

module.exports = { isPublicRoute, slugOf, origin, page, html, robots, sitemap };
