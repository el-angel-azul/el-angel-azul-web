// Información verificada por admin-permission-actions.test.js. No autoriza
// solicitudes: cada API conserva sus guardas y requisitos propios.
// Administración figura sin Caja ni cobros: los registra Caja salvo que el servidor habilite ese permiso (EAA_ADMINISTRACION_COBRA).
export const permissionActions = [
  {id:'consultar-cuentas',label:'Consultar cuentas del panel',method:'GET',path:'/api/admin/usuarios',profiles:['admin','total'],status:200},
  {id:'consultar-atencion',label:'Consultar Atención',method:'GET',path:'/api/admin/atencion/inicio',profiles:['admin','atencion','atencion_turismo','total','tesoreria','administracion'],status:200},
  {id:'consultar-productos',label:'Consultar productos estudiantiles',method:'GET',path:'/api/admin/comercial/productos',profiles:['admin','vendedor','total','tesoreria','administracion'],status:200},
  {id:'editar-productos',label:'Crear o editar productos estudiantiles',method:'POST',path:'/api/admin/comercial/productos',profiles:['admin','total','tesoreria'],status:400},
  {id:'consultar-caja',label:'Consultar Caja',method:'GET',path:'/api/admin/caja',profiles:['admin','caja','total','tesoreria'],status:200},
  {id:'reabrir-caja',label:'Reabrir la caja cerrada por error en el día',method:'POST',path:'/api/admin/caja/reabrir',profiles:['total','tesoreria'],status:400},
  {id:'aprobar-ficha',label:'Aprobar una ficha de adhesión',method:'POST',path:'/api/admin/atencion/fichas/:id/revision',body:{estado:'aprobada'},profiles:['admin','total','tesoreria','administracion'],status:404},
  {id:'cobrar',label:'Registrar un cobro estudiantil en Caja',method:'POST',path:'/api/admin/caja/pasajeros/:id/cobrar',profiles:['admin','caja','total','tesoreria'],status:400},
  {id:'anular',label:'Anular un cobro',method:'POST',path:'/api/admin/pagos/:id/anular',profiles:['admin','caja','total','tesoreria','administracion'],status:400},
  {id:'conciliar',label:'Confirmar una conciliación de transferencia',method:'POST',path:'/api/admin/caja/conciliar',profiles:['admin','caja','total','tesoreria'],status:400},
  {id:'consultar-salidas',label:'Consultar salidas operativas',method:'GET',path:'/api/admin/academico/salidas',profiles:['admin','agencia','operaciones','total','tesoreria','administracion'],status:200},
  {id:'editar-logistica',label:'Guardar logística de una salida',method:'POST',path:'/api/admin/academico/contingentes/:id/logistica',profiles:['admin','operaciones','total','tesoreria'],status:400},
  {id:'autorizar-lista',label:'Confirmar la lista de una salida',method:'POST',path:'/api/admin/academico/contingentes/:id/lista',profiles:['admin','operaciones','total','tesoreria'],status:400},
  {id:'decidir-refinanciacion',label:'Registrar la decisión de una refinanciación',method:'POST',path:'/api/admin/atencion/pasajeros/:id/refinanciaciones/:id/decision',profiles:['admin','total','tesoreria','administracion'],status:400},
  {id:'configurar-plan',label:'Configurar precio y condiciones de un plan',method:'POST',path:'/api/admin/finanzas/planes/:id',profiles:['admin','total','tesoreria'],status:404},
  {id:'confirmar-cuenta',label:'Confirmar la cuenta de un pasajero',method:'POST',path:'/api/admin/finanzas/pasajeros/:id/confirmar',profiles:['admin','total','tesoreria'],status:404},
  {id:'imputar',label:'Imputar un pago a cuotas',method:'POST',path:'/api/admin/finanzas/imputaciones',profiles:['admin','caja','total','tesoreria'],status:400},
  {id:'configurar-mora',label:'Configurar la regla de mora de un contrato',method:'POST',path:'/api/admin/finanzas/mora/contratos/:id',profiles:['admin','total'],status:400},
  {id:'configurar-fecha-cobro',label:'Configurar la fecha permitida de los cobros',method:'POST',path:'/api/admin/configuracion/regla-fecha-cobro',profiles:['admin','total'],status:400},
  {id:'configurar-recargo',label:'Configurar el valor general del recargo',method:'POST',path:'/api/admin/configuracion/recargo',profiles:['admin','total'],status:400},
  {id:'inscripcion-presencial',label:'Registrar una inscripción presencial',method:'POST',path:'/api/public/fichas',body:{modalidad:'presencial'},profiles:['admin','total','tesoreria','administracion'],status:400},
  {id:'generar-codigo-contrato',label:'Generar el código de un contrato grupal',method:'POST',path:'/api/google-sheets',body:{sheet:'CONTRATOS',rows:[{generar_codigo:'1'}]},profiles:['admin','total','tesoreria'],status:200}
];
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function renderPermissionMatrix(roles) {
  const profiles=Object.keys(roles);
  return `<section aria-label="Acciones por perfil" data-permission-matrix>
    <h3>Acciones por perfil</h3>
    <p>Habilitado indica que el perfil tiene acceso a esa acción. Cada operación sigue requiriendo una cuenta habilitada, datos válidos, el estado correcto del registro y las confirmaciones del circuito.</p>
    <p>Esta consulta no concede permisos ni reemplaza la aprobación del dueño cuando corresponde. Incluye las acciones verificadas; los demás permisos se controlan en cada pantalla y en el servidor.</p>
    <div class="admin-pasajeros-table-wrap" tabindex="0" role="region" aria-label="Tabla de acciones por perfil; desplazá horizontalmente para ver todos los perfiles">
      <table class="admin-pasajeros-table"><caption class="sr-only">Acceso por perfil a las acciones verificadas</caption>
        <thead><tr><th scope="col">Acción</th>${profiles.map(profile=>`<th scope="col">${escape(roles[profile])}</th>`).join('')}</tr></thead>
        <tbody>${permissionActions.map(action=>`<tr data-permission-action="${action.id}"><th scope="row">${escape(action.label)}</th>${profiles.map(profile=>`<td>${action.profiles.includes(profile)?'Habilitado':'Sin acceso'}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
  </section>`;
}
