const db=require('./db');
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const identifier=/^[a-z0-9_]{0,80}$/i;

const exportFilterKeys = new Set(['anio','vendedor','colegio','temporada','destino','q','estado','desde','hasta','alertas','pendiente','paquete']);
function exportCutoff(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||
    !Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value) return null;
  const parts=new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Cordoba',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  const part=type=>parts.find(p=>p.type===type).value;
  return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
}

const profiles = new Set(['agencia','atencion','caja','vendedor','operaciones','total','tesoreria','administracion']);
const emailStates = new Set(['pendiente','error','enviado','sin_configurar']);
function safeNewSummary(entity, action, detail) {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return null;
  if(entity==='reporte'&&action==='exportar') {
    const authorized=detail.reporte==='lista_autorizada';
    const parts=authorized?['Lista autorizada de salida']:typeof detail.reporte==='string'?[detail.reporte]:[];
    if(authorized&&typeof detail.revision==='string'&&/^[1-9]\d{0,9}$/.test(detail.revision)&&Number(detail.revision)<=2147483647) parts.push('Revisión '+detail.revision);
    if(Number.isSafeInteger(detail.filas)&&detail.filas>=0) parts.push(detail.filas+(detail.filas===1?' fila':' filas'));
    const cutoff=exportCutoff(detail.corte);
    if(cutoff) parts.push('Corte: '+cutoff);
    if(!authorized) {
      const filters=detail.filtros&&typeof detail.filtros==='object'&&!Array.isArray(detail.filtros)?Object.entries(detail.filtros).filter(([key,value])=>exportFilterKeys.has(key)&&['string','number','boolean'].includes(typeof value)).sort(([a],[b])=>a.localeCompare(b)):[];
      parts.push('Filtros: '+(filters.map(([key,value])=>key+'='+value).join(', ')||'sin filtros'));
    }
    return parts.join(' · ');
  }
  if(entity==='importacion_tutores_historicos_local'&&action==='aplicar') {
    const parts=[];
    if(typeof detail.lote==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(detail.lote)) parts.push('Lote: '+detail.lote);
    if(detail.resumen&&typeof detail.resumen==='object'&&!Array.isArray(detail.resumen)) {
      for(const [key,label] of [['solicitudes_creadas','Solicitudes creadas'],['pendientes','Pendientes'],
        ['identidades_verificadas','Identidades verificadas'],['vinculos_creados','Vínculos creados'],['accesos_creados','Accesos creados']]) {
        const count=detail.resumen[key];
        if(Number.isSafeInteger(count)&&count>=0) parts.push(label+': '+count);
      }
    }
    return parts.join(' · ')||null;
  }
  if(entity==='importacion_numeracion_historica_local'&&action==='aplicar') {
    const parts=[];
    if(typeof detail.lote==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(detail.lote)) parts.push('Lote: '+detail.lote);
    if(detail.resumen&&typeof detail.resumen==='object'&&!Array.isArray(detail.resumen)) {
      for(const [key,label] of [['clientes_creados','Clientes creados'],['clientes_existentes','Clientes existentes'],
        ['individuales_creados','Contratos individuales creados'],['individuales_existentes','Contratos individuales existentes'],['series_ausentes','Series ausentes']]) {
        const count=detail.resumen[key];
        if(Number.isSafeInteger(count)&&count>=0) parts.push(label+': '+count);
      }
    }
    return parts.join(' · ')||null;
  }
  if(entity==='importacion_contrato_historico_local'&&action==='aplicar') {
    const parts=[];
    if(typeof detail.lote==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(detail.lote)) parts.push('Lote: '+detail.lote);
    if(detail.resumen&&typeof detail.resumen==='object'&&!Array.isArray(detail.resumen)) {
      for(const [key,label] of [['contratos','Contratos'],['planes','Planes'],['suscriptores','Suscriptores']]) {
        const count=detail.resumen[key];
        if(Number.isSafeInteger(count)&&count>=0) parts.push(label+': '+count);
      }
      if(typeof detail.resumen.firma_pendiente==='boolean') parts.push(detail.resumen.firma_pendiente?'Firma pendiente':'Firma registrada');
      if(typeof detail.resumen.fuente_documental_cotejada==='boolean') parts.push(detail.resumen.fuente_documental_cotejada?'Fuente cotejada':'Fuente documental sin cotejar');
    }
    return parts.join(' · ')||null;
  }
  if(entity==='importacion_revisiones_local'&&action==='aplicar') {
    const parts=[];
    if(typeof detail.lote==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(detail.lote)) parts.push('Lote: '+detail.lote);
    if(detail.resumen&&typeof detail.resumen==='object'&&!Array.isArray(detail.resumen)) {
      for(const [key,label] of [['revisiones','Revisiones'],['cuotas','Cuotas'],['cobros','Cobros'],
        ['imputaciones','Imputaciones'],['anulaciones','Anulaciones'],['autorizaciones','Autorizaciones'],['acreditaciones','Acreditaciones']]) {
        const count=detail.resumen[key];
        if(Number.isSafeInteger(count)&&count>=0) parts.push(label+': '+count);
      }
    }
    return parts.join(' · ')||null;
  }
  if (entity === 'admin_usuario' && action === 'provisionar') {
    const parts = [];
    if (typeof detail.usuario === 'string' && /^[a-z][a-z0-9_]{2,31}$/.test(detail.usuario)) parts.push(detail.usuario);
    if (typeof detail.perfil === 'string' && profiles.has(detail.perfil)) parts.push('Perfil: ' + detail.perfil);
    if (typeof detail.activo === 'boolean') parts.push(detail.activo ? 'Habilitada' : 'Deshabilitada');
    return parts.join(' · ') || null;
  }
  if (entity === 'reenvio_ficha' && ['solicitar','fallo','enviado'].includes(action)) {
    const parts = [];
    if (typeof detail.ficha_id === 'string' && UUID.test(detail.ficha_id)) parts.push('Ficha: ' + detail.ficha_id);
    if (Number.isSafeInteger(detail.intentos) && detail.intentos >= 0) parts.push('Intentos: ' + detail.intentos);
    return parts.join(' · ') || null;
  }
  if (entity === 'ficha_adhesion' && action === 'resultado_automatico_anterior' &&
      typeof detail.estado === 'string' && emailStates.has(detail.estado)) return 'Estado automático: ' + detail.estado;
  return null;
}

async function list(params) {
  const entity=(params.get('entidad')||'').trim().toLowerCase().replace(/\s+/g,'_');
  const action=(params.get('accion')||'').trim().toLowerCase().replace(/\s+/g,'_');
  const record=(params.get('registro')||'').trim()||null;
  const before=params.get('antes')||null;
  const user=(params.get('usuario')||'').trim().toLowerCase();
  const size=40;
  if(!identifier.test(entity)||!identifier.test(action)||!identifier.test(user)||(record&&!UUID.test(record))||
    (before&&(!/^[1-9]\d{0,18}$/.test(before)||BigInt(before)>9223372036854775807n))) {
    throw Object.assign(new Error('Revisá los filtros de auditoría.'),{statusCode:400});
  }
  const {rows}=await db.getPool().query(`select id::text,entidad,entidad_id,accion,created_at,
      case when entidad='admin_usuario' and accion='provisionar' then
        jsonb_build_object('usuario',detalle->'usuario','perfil',detalle->'perfil','activo',detalle->'activo')
      when entidad='reenvio_ficha' and accion in ('solicitar','fallo','enviado') then
        jsonb_build_object('ficha_id',detalle->'ficha_id','intentos',detalle->'intentos')
      when entidad='ficha_adhesion' and accion='resultado_automatico_anterior' then
        jsonb_build_object('estado',detalle->'estado')
      when entidad='reporte' and accion='exportar' and detalle->>'reporte'='lista_autorizada' then
        jsonb_build_object('reporte','lista_autorizada','revision',detalle->'filtros'->'exportarRevision',
          'filas',detalle->'filas','corte',detalle->'corte')
      when entidad='reporte' and accion='exportar' then
        jsonb_build_object('reporte',detalle->'reporte','filas',detalle->'filas','corte',detalle->'corte',
          'filtros',coalesce((select jsonb_object_agg(key,value) from jsonb_each(
            case when jsonb_typeof(detalle->'filtros')='object' then detalle->'filtros' else '{}'::jsonb end)
            where key in ('vendedor','colegio','temporada','destino','q','estado','desde','hasta','alertas','pendiente','paquete')),'{}'::jsonb))
      when entidad='importacion_tutores_historicos_local' and accion='aplicar' then
        jsonb_build_object('lote',detalle->'lote','resumen',jsonb_build_object(
          'solicitudes_creadas',detalle->'resumen'->'solicitudes_creadas','pendientes',detalle->'resumen'->'pendientes',
          'identidades_verificadas',detalle->'resumen'->'identidades_verificadas','vinculos_creados',detalle->'resumen'->'vinculos_creados',
          'accesos_creados',detalle->'resumen'->'accesos_creados'))
      when entidad='importacion_numeracion_historica_local' and accion='aplicar' then
        jsonb_build_object('lote',detalle->'lote','resumen',jsonb_build_object(
          'clientes_creados',detalle->'resumen'->'clientes_creados','clientes_existentes',detalle->'resumen'->'clientes_existentes',
          'individuales_creados',detalle->'resumen'->'individuales_creados','individuales_existentes',detalle->'resumen'->'individuales_existentes',
          'series_ausentes',detalle->'resumen'->'series_ausentes'))
      when entidad='importacion_contrato_historico_local' and accion='aplicar' then
        jsonb_build_object('lote',detalle->'lote','resumen',jsonb_build_object(
          'contratos',detalle->'resumen'->'contratos','planes',detalle->'resumen'->'planes',
          'suscriptores',detalle->'resumen'->'suscriptores','firma_pendiente',detalle->'resumen'->'firma_pendiente',
          'fuente_documental_cotejada',detalle->'resumen'->'fuente_documental_cotejada'))
      when entidad='importacion_revisiones_local' and accion='aplicar' then
        jsonb_build_object('lote',detalle->'lote','resumen',jsonb_build_object(
          'revisiones',detalle->'resumen'->'revisiones','cuotas',detalle->'resumen'->'cuotas',
          'cobros',detalle->'resumen'->'cobros','imputaciones',detalle->'resumen'->'imputaciones',
          'anulaciones',detalle->'resumen'->'anulaciones','autorizaciones',detalle->'resumen'->'autorizaciones',
          'acreditaciones',detalle->'resumen'->'acreditaciones'))
      end as detalle_resumen,
      case when actor_username like 'familia:%' or actor_username like 'portal:%' then 'Familia'
        else actor_username end as usuario,
      case when entidad='reporte' and accion='exportar' and detalle->>'reporte'='lista_autorizada' then null
      when entidad='reporte' and accion='exportar' then null
      when entidad='importacion_historica_local' and accion='aplicar' then
        concat_ws(' · ', 'Lote: '||(detalle->>'lote'),
          'Cuentas: '||(detalle->'resumen'->>'cuentas'),
          'Cuotas: '||(detalle->'resumen'->>'cuotas'),
          'Cobros: '||(detalle->'resumen'->>'cobros'),
          'Imputaciones: '||(detalle->'resumen'->>'imputaciones'),
          'Acreditaciones históricas: '||(detalle->'resumen_cobros'->>'acreditaciones'),
          'Cobros anulados: '||(detalle->'resumen_cobros'->>'anulados'))
      when entidad='reincorporacion' and accion='grabar' then
        concat_ws(' · ','Chequera versión '||(detalle->>'revision_cuenta'),'Motivo: '||(detalle->>'motivo'))
      when entidad='caja' and accion='reabrir' then
        concat_ws(' · ','Cierre anterior de '||(detalle->>'cerrada_por'),'Motivo: '||(detalle->>'motivo'))
      when entidad='admin_usuario' and accion in ('editar','configurar') then
        concat_ws(' · ',detalle->>'usuario',
          case when detalle->'campos' ? 'nombre' then 'Nombre actualizado' end,
          case when detalle->'campos' ? 'activo' then
            case detalle->>'activo' when 'true' then 'Habilitada' when 'false' then 'Deshabilitada' end
          end,
          case when detalle->'campos' ? 'perfil' then
            concat('Perfil: ',detalle->>'perfil_anterior',' → ',detalle->>'perfil_nuevo')
          end)
      end as resumen
    from eventos_administrativos
    where ($1='' or ($1<>'importaciones_locales' and entidad=$1)
      or ($1='importaciones_locales' and entidad in ('importacion_historica_local','importacion_revisiones_local','importacion_contrato_historico_local','importacion_numeracion_historica_local','importacion_tutores_historicos_local')))
      and ($2='' or accion=$2)
      and ($3::uuid is null or entidad_id=$3)
      and ($4::bigint is null or id<$4)
      and ($6='' or actor_username=$6)
    order by eventos_administrativos.id desc limit $5`,[entity,action,record,before,size+1,user]);
  const events=rows.slice(0,size).map(({detalle_resumen, ...row}) => ({
    ...row, resumen: safeNewSummary(row.entidad,row.accion,detalle_resumen) || row.resumen
  }));
  return {eventos:events,siguiente:rows.length>size?events.at(-1).id:null};
}
module.exports={list};
