// Resultados del buscador global. El servidor ya filtra los grupos por perfil y arma los
// enlaces a la pantalla de cada registro; acá solo se muestran.
const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export async function mountGlobalSearch(root, q) {
  const heading = `<header class="at-page-head"><div><h1>Resultados para «${esc(q)}»</h1>
    <p>Hasta cinco coincidencias por sección. Abrí un resultado para verlo en su módulo.</p></div></header>`;
  root.innerHTML = heading + '<p role="status">Buscando…</p>';
  try {
    const response = await fetch('/api/admin/buscar?' + new URLSearchParams({q}), {cache:'no-store'});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No pudimos completar la búsqueda.');
    if (!root.isConnected) return;
    root.innerHTML = heading + data.grupos.map(group => {
      const id = 'global-search-' + group.id;
      return `<section class="admin-global-search-group" aria-labelledby="${id}">
        <h2 id="${id}">${esc(group.titulo)}</h2>
        ${group.resultados.length ? `<ul>${group.resultados.map(row => `<li>
          <a href="${esc(row.enlace)}"><strong>${esc(row.titulo)}</strong>${row.detalle ? `<span>${esc(row.detalle)}</span>` : ''}</a>
        </li>`).join('')}</ul>` : '<p>Sin resultados.</p>'}
      </section>`;
    }).join('');
  } catch (error) {
    if (!root.isConnected) return;
    root.innerHTML = heading + '<p role="alert"></p>';
    root.querySelector('[role=alert]').textContent = error.message;
  }
}
