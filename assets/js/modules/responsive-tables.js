// Tablas de datos del panel y de Mi viaje: cuando el ancho disponible no alcanza para todas las columnas,
// cada fila pasa a ser una tarjeta con «rótulo: valor», así la información completa se ve sin desplazar de costado.
// Las tablas con diseño propio (lista de Inscripciones) se dejan como están.
(() => {
  // [selector de la tabla, ancho mínimo (px) que necesita para mostrarse como tabla]
  const REGLAS = [
    ['.admin-pasajeros-table--compact', 1260],
    ['.admin-payment-ledger', 1100],
    ['.admin-colegios-table', 720],
    ['.admin-account-table', 720],
    ['.admin-users-table', 680],
    ['.portal-private-table-wrap table', 660],
    ['.at-extras-list table', 600]
  ];
  const EXCLUIDAS = '.admin-fichas-table';
  const vistas = new WeakSet();
  let pendiente = false;

  const umbral = (tabla) => REGLAS.find(([selector]) => tabla.matches(selector))?.[1] || 0;
  const textoEncabezado = (th) => (th?.textContent || '').trim();

  function etiquetar(tabla) {
    const encabezados = [...tabla.querySelectorAll('thead th')].map(textoEncabezado);
    tabla.querySelectorAll('tbody tr').forEach((fila) => {
      [...fila.children].forEach((celda, i) => {
        if (celda.colSpan > 1) return;
        const etiqueta = encabezados[i] || '';
        if (celda.dataset.label !== etiqueta) celda.dataset.label = etiqueta;
        // Una celda con botones es la botonera de la tarjeta: va al pie, sin rótulo.
        celda.classList.toggle('celda-acciones', Boolean(celda.querySelector('button')));
      });
    });
  }

  // Al pasar a tarjetas el navegador pierde la semántica de tabla: se la devolvemos con roles.
  function roles(tabla, activos) {
    const mapa = [[tabla, 'table'], ...[...tabla.querySelectorAll('thead, tbody')].map((n) => [n, 'rowgroup']), ...[...tabla.querySelectorAll('tr')].map((n) => [n, 'row']), ...[...tabla.querySelectorAll('th')].map((n) => [n, 'columnheader']), ...[...tabla.querySelectorAll('td')].map((n) => [n, 'cell'])];
    mapa.forEach(([nodo, rol]) => { if (activos) nodo.setAttribute('role', rol); else nodo.removeAttribute('role'); });
  }

  function ajustar(contenedor, tabla) {
    const minimo = umbral(tabla);
    const tarjetas = minimo > 0 && contenedor.clientWidth > 0 && contenedor.clientWidth < minimo;
    if (contenedor.classList.contains('es-tarjetas') === tarjetas) return;
    contenedor.classList.toggle('es-tarjetas', tarjetas);
    roles(tabla, tarjetas);
  }

  const observador = typeof ResizeObserver === 'function' ? new ResizeObserver((entradas) => {
    for (const { target } of entradas) { const tabla = target.querySelector('table'); if (tabla) ajustar(target, tabla); }
  }) : null;

  function procesar() {
    pendiente = false;
    document.querySelectorAll('.admin-pasajeros-table-wrap, .portal-private-table-wrap, .at-extras-list').forEach((contenedor) => {
      const tabla = contenedor.querySelector('table');
      if (!tabla || tabla.matches(EXCLUIDAS)) return;
      etiquetar(tabla);
      if (!vistas.has(contenedor)) { vistas.add(contenedor); observador?.observe(contenedor); }
      ajustar(contenedor, tabla);
      if (contenedor.classList.contains('es-tarjetas')) roles(tabla, true);
    });
  }

  // Las pantallas se vuelven a dibujar y las búsquedas reemplazan filas: se reprocesa en el siguiente cuadro.
  new MutationObserver(() => { if (!pendiente) { pendiente = true; requestAnimationFrame(procesar); } }).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', () => { if (!pendiente) { pendiente = true; requestAnimationFrame(procesar); } });
  procesar();
  window.ElAngelAzulTablas = { refresh: procesar };
})();
