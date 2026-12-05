const {formatMoney} = require('./format-money');
const db = require('./db');
const { plans } = require('./student-accounts');
const fail = (message, statusCode = 400) => Object.assign(new Error(message), {statusCode});

const isDate=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
const isId=value=>typeof value==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

async function read(id) {
  const {rows: [contract]} = await db.getPool().query(`
    select c.id,c.codigo_contrato,g.curso,g.division,co.nombre as colegio,
           v.titulo as producto,v.fecha_salida::text,v.fecha_regreso::text,
           coalesce(d.revision,0) as revision,d.suscriptores,d.fecha_limite_pago::text, v.anio as temporada,
           o.id as oportunidad_id,o.titulo as oportunidad,o.vendedor,
           p.id as propuesta_id,p.revision as propuesta_revision,p.titulo as propuesta,
           a.autorizada_en
    from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    left join grupos g on g.id=c.grupo_id left join colegios co on co.id=g.colegio_id
    left join datos_contrato_grupal d on d.contrato_id=c.id
    left join oportunidades_estudiantiles o on o.contrato_id=c.id
    left join propuestas_comerciales p on p.id=o.propuesta_cierre_id
    left join autorizaciones_propuestas_comerciales a on a.propuesta_id=p.id
    where c.id=$1
  `,[id]);
  if (!contract) throw fail('No encontramos ese contrato estudiantil.',404);
  const options = (await plans()).filter(plan => plan.contrato_id === id);
  const {rows:[firmado]}=await db.getPool().query(`select cf.*,cf.fecha_firma::text as fecha_firma,d.nombre_original
    from condiciones_contratos_firmados cf join documentos d on d.id=cf.documento_id where cf.contrato_id=$1`,[id]);
  const documentosFirma=firmado?[]:(await db.getPool().query(`select id,nombre_original from documentos
    where contrato_id=$1 and tipo_documento='contrato_firmado' and estado='aprobado'
      and nombre_original is not null order by uploaded_at desc,id limit 50`,[id])).rows;
  const adendas=firmado?(await db.getPool().query(`select a.*,a.fecha_firma::text as fecha_firma,d.nombre_original
    from adendas_contratos a join documentos d on d.id=a.documento_id
    where a.contrato_id=$1 order by a.numero desc`,[id])).rows:[];
  const documentosAdenda=firmado?(await db.getPool().query(`select d.id,d.nombre_original from documentos d
    where d.contrato_id=$1 and d.tipo_documento='adenda_firmada' and d.estado='aprobado'
      and d.nombre_original is not null and not exists(select 1 from adendas_contratos a where a.documento_id=d.id)
    order by d.uploaded_at desc,d.id limit 50`,[id])).rows:[];
  return {contract,options,firmado:firmado||null,documentosFirma,adendas,documentosAdenda};
}

function normalize(body) {
  if (!body || !Number.isInteger(body.revision) || body.revision < 0 ||
      !Array.isArray(body.suscriptores) || body.suscriptores.length !== 2) {
    throw fail('Completá los datos de los dos suscriptores.');
  }
  const subscribers = body.suscriptores.map(row => {
    const nombre = String(row?.nombre ?? '').trim();
    const dni = String(row?.dni ?? '').trim();
    const telefono = String(row?.telefono ?? '').trim();
    const email = String(row?.email ?? '').trim();
    if (nombre.length < 3 || nombre.length > 120 || !/^\d{7,8}$/.test(dni) ||
        telefono.length > 40 || email.length > 160 ||
        (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      throw fail('Revisá el nombre, DNI y datos de contacto de cada suscriptor.');
    }
    return {nombre,dni,telefono,email};
  });
  if (subscribers[0].dni === subscribers[1].dni) throw fail('Los suscriptores deben ser dos personas distintas.');
  const deadline = body.fecha_limite_pago || null;
  if (deadline && (typeof deadline !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
      !Number.isFinite(Date.parse(deadline)) || new Date(deadline).toISOString().slice(0,10) !== deadline)) {
    throw fail('Revisá la fecha límite de pago.');
  }
  return {subscribers,deadline};
}

async function save(id, body, actor) {
  const {subscribers,deadline} = normalize(body);
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const {rows: [contract]} = await client.query(`
      select c.id,v.fecha_salida::text from contratos c
      join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
      where c.id=$1 for update of c
    `,[id]);
    if (!contract) throw fail('No encontramos ese contrato estudiantil.',404);
    if (deadline && contract.fecha_salida && deadline > contract.fecha_salida) {
      throw fail('La fecha límite de pago no puede quedar después de la salida.');
    }
    const {rows: [current]} = await client.query('select revision from datos_contrato_grupal where contrato_id=$1',[id]);
    if ((current?.revision || 0) !== body.revision) throw fail('El contrato cambió. Volvé a abrirlo antes de guardar.',409);
    const revision = body.revision + 1;
    await client.query(`insert into datos_contrato_grupal values ($1,$2,$3::jsonb,$4)
      on conflict (contrato_id) do update set revision=excluded.revision,
      suscriptores=excluded.suscriptores,fecha_limite_pago=excluded.fecha_limite_pago`,
    [id,revision,JSON.stringify(subscribers),deadline]);
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values('contrato_grupal',$1,'actualizar_suscriptores',$2,jsonb_build_object('revision',$3::integer))`,
    [id,actor,revision]);
    await client.query('COMMIT');
    return {revision};
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
async function recordSigned(id,input,actor) {
 const {documentoId,fechaFirma,confirmada,revision}=input||{};
 const terms=typeof input?.condiciones==='string'?input.condiciones.trim():'';
 const services=typeof input?.servicios==='string'?input.servicios.trim():'';
 if (confirmada!==true || !Number.isInteger(revision) || revision<1 ||
   !isId(documentoId) || !isDate(fechaFirma) ||
   terms.length<3 || terms.length>6000 || services.length<3 || services.length>6000) {
   throw fail('Completá el documento, la fecha de firma, los servicios y las condiciones, y confirmá el registro.');
 }
 const client=await db.getPool().connect();
 try {
   await client.query('BEGIN');
   const {rows:[contract]}=await client.query(`select c.codigo_contrato,v.id as viaje_id,v.titulo as producto,v.destino,v.nivel,v.anio as temporada,
     v.fecha_salida::text,v.fecha_regreso::text,g.curso,g.division,co.id as colegio_id,co.nombre as colegio,
     (now() at time zone 'America/Argentina/Cordoba')::date::text as hoy
     from contratos c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
     join grupos g on g.id=c.grupo_id join colegios co on co.id=g.colegio_id where c.id=$1
     for update of c for share of v,g,co`,[id]);
   if (!contract) throw fail('No encontramos ese contrato estudiantil con su colegio.',404);
   const {rows:[existing]}=await client.query(`select documento_id,fecha_firma::text,condiciones,servicios,datos,registrado_por
     from condiciones_contratos_firmados where contrato_id=$1`,[id]);
   if (existing) {
     if (existing.documento_id!==documentoId.toLowerCase() || existing.fecha_firma!==fechaFirma ||
         existing.condiciones!==terms || existing.servicios!==services ||
         existing.datos.revision_suscriptores!==revision || existing.registrado_por!==actor) {
       throw fail('Las condiciones firmadas ya quedaron registradas en el historial.',409);
     }
     await client.query('COMMIT');
     return {creada:false};
   }
   if (fechaFirma>contract.hoy) throw fail('La fecha de firma no puede ser futura.');
   const {rows:[subscribers]}=await client.query('select revision,suscriptores,fecha_limite_pago::text from datos_contrato_grupal where contrato_id=$1',[id]);
   if (!subscribers || subscribers.suscriptores.length!==2 || subscribers.revision!==revision) {
     throw fail('Verificá los dos suscriptores y volvé a consultar el contrato.',409);
   }
   const {rows:[document]}=await client.query(`select id from documentos where id=$1 and contrato_id=$2
     and tipo_documento='contrato_firmado' and estado='aprobado' and nombre_original is not null for share`,[documentoId,id]);
   if (!document) throw fail('Elegí un PDF firmado y aprobado de este contrato.',409);
   const {rows:[commercial]}=await client.query(`select o.vendedor,o.propuesta_cierre_id,p.precio_pasajero_centavos::text
     from oportunidades_estudiantiles o left join propuestas_comerciales p on p.id=o.propuesta_cierre_id
     where o.contrato_id=$1`,[id]);
   const {rows:financing}=await client.query(`select p.id,p.nombre,p.cuotas,cp.version,cp.moneda,
     cp.total_centavos::text,cp.cronograma,cp.condiciones
     from planes_pago p join condiciones_planes cp on cp.plan_id=p.id
     where p.contrato_id=$1 and p.activo order by p.id`,[id]);
   const {hoy,...product}=contract;
   const data={...product,vendedor:commercial?.vendedor||null,propuesta_id:commercial?.propuesta_cierre_id||null,
     precio_propuesta_centavos:commercial?.precio_pasajero_centavos??null,
     revision_suscriptores:revision,suscriptores:subscribers.suscriptores,
     fecha_limite_pago:subscribers.fecha_limite_pago,financiaciones:financing};
   await client.query(`insert into condiciones_contratos_firmados
    (contrato_id,documento_id,fecha_firma,condiciones,servicios,datos,registrado_por)
    values($1,$2,$3,$4,$5,$6::jsonb,$7)`,[id,documentoId,fechaFirma,terms,services,JSON.stringify(data),actor]);
   await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username)
     values('contrato_grupal',$1,'registrar_condiciones_firmadas',$2)`,[id,actor]);
   await client.query('COMMIT');
   return {creada:true};
 } catch(error) {
   await client.query('ROLLBACK');
   throw error;
 } finally { client.release(); }
}
async function recordAddendum(id,input,actor) {
 const {documentoId,fechaFirma,confirmada}=input||{};
 const summary=typeof input?.resumen==='string'?input.resumen.trim():'';
 if (confirmada!==true || !isId(documentoId) || !isDate(fechaFirma) || summary.length<3 || summary.length>6000) {
   throw fail('Elegí el PDF aprobado y completá la fecha y el resumen de la adenda.');
 }
 const client=await db.getPool().connect();
 try {
   await client.query('BEGIN');
   const {rows:[signed]}=await client.query(`select fecha_firma::text,
     (now() at time zone 'America/Argentina/Cordoba')::date::text as hoy from condiciones_contratos_firmados
     where contrato_id=$1 for update`,[id]);
   if (!signed) throw fail('Primero registrá el contrato firmado original.',409);
   if (fechaFirma<signed.fecha_firma || fechaFirma>signed.hoy) throw fail('La fecha de la adenda debe estar entre la firma original y hoy.');
   const {rows:[prior]}=await client.query(`select contrato_id,numero,fecha_firma::text,resumen,registrado_por
     from adendas_contratos where documento_id=$1`,[documentoId]);
   if (prior) {
     if (prior.contrato_id!==id||prior.fecha_firma!==fechaFirma||prior.resumen!==summary||prior.registrado_por!==actor) {
       throw fail('Ese documento ya está vinculado a una adenda.',409);
     }
     await client.query('COMMIT');
     return {numero:prior.numero,creada:false};
   }
   const {rows:[document]}=await client.query(`select id from documentos where id=$1 and contrato_id=$2
     and tipo_documento='adenda_firmada' and estado='aprobado' and nombre_original is not null for share`,[documentoId,id]);
   if (!document) throw fail('Elegí un PDF de adenda aprobado de este contrato.',409);
   const {rows:[entry]}=await client.query(`insert into adendas_contratos(contrato_id,numero,documento_id,fecha_firma,resumen,registrado_por)
     select $1,coalesce(max(numero),0)+1,$2,$3,$4,$5 from adendas_contratos where contrato_id=$1 returning numero`,
     [id,documentoId,fechaFirma,summary,actor]);
   await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
     values('contrato_grupal',$1,'registrar_adenda_firmada',$2,jsonb_build_object('numero',$3::integer))`,[id,actor,entry.numero]);
   await client.query('COMMIT');
   return {numero:entry.numero,creada:true};
 } catch(error) {
   await client.query('ROLLBACK');
   throw error;
 } finally { client.release(); }
}
async function downloadSummary(id) {
 const {contract,firmado,adendas}=await read(id);
 if (!firmado) throw fail('Primero registrá el contrato firmado original.',409);
 const {render,date}=require('./internal-record-pdf');
 const agreed=firmado.datos;
 const day=value=>value ? String(value).slice(0,10).split('-').reverse().join('/') : 'Sin datos';
 return render('Ficha operativa del contrato grupal',({write,bold,space})=>{
  write('Ficha operativa del contrato '+contract.codigo_contrato,bold,18);
  write('Uso interno. Para efectos contractuales, consultar los documentos firmados.');
  space();
  write('Datos al registrar la firma',bold,13);
  write('Firma: '+day(firmado.fecha_firma)+' · Registro: '+date.format(new Date(firmado.registrado_en))+' · '+firmado.registrado_por);
  write('Colegio: '+(agreed.colegio||'Sin datos'));
  write('Producto: '+(agreed.producto||'Sin datos'));
  write('Destino y temporada: '+(agreed.destino||'Sin datos')+' · '+(agreed.temporada||'Sin datos'));
  write('Salida: '+day(agreed.fecha_salida)+' · Regreso: '+day(agreed.fecha_regreso));
  write('Fecha límite de pago: '+day(agreed.fecha_limite_pago));
  for (const person of agreed.suscriptores) write('Suscriptor: '+person.nombre);
  space();
  write('Servicios acordados',bold,13);
  write(firmado.servicios);
  space();
  write('Condiciones firmadas',bold,13);
  write(firmado.condiciones);
  space();
  write('Planes al registrar la firma',bold,13);
  for (const plan of agreed.financiaciones) {
   const total=formatMoney(plan.total_centavos,{style:'currency',currency:plan.moneda||'ARS'});
   write(plan.nombre+' · '+total+' · Versión '+plan.version);
  }
  space();
  write('Adendas firmadas',bold,13);
  if (!adendas.length) write('Sin adendas registradas.');
  for (const entry of adendas) {
   write('Adenda '+entry.numero+' · '+day(entry.fecha_firma),bold);
   write(entry.resumen);
   write('Registrada por '+entry.registrado_por+' el '+date.format(new Date(entry.registrado_en)));
   space();
  }
 });
}

module.exports = {read,save,recordSigned,recordAddendum,downloadSummary,normalizeSubscribers:normalize};
