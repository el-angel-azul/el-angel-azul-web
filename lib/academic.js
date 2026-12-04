// Organización académica y operativa; no cambia contratos ni importes.
const crypto=require('node:crypto');const db=require('./db');const {version}=require('./admin-write');
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const nullableId=(value,label)=>{if(value===null||value===undefined||value==='')return null;if(typeof value!=='string'||!UUID.test(value))throw fail(label+' no válido.');return value.toLowerCase();};
const dated=key=>{if(key===undefined)return undefined;if(key===null||key==='')return null;if(typeof key!=='string')throw fail('Ingresá fechas válidas.');const value=key;if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number(value.slice(0,4))<1||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw fail('Ingresá fechas válidas.');return value;};
const dto=row=>({...row,_version:version(row)});
async function transaction(run,readOnly=false){const client=await db.getPool().connect();try{await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');const result=await run(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
async function audit(client,entity,id,action,actor,details={}){await client.query('insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5::jsonb)',[entity,id,action,actor,JSON.stringify(details)]);}
const selects={
 promociones:'select id,colegio_id,nivel,anio_egreso,nombre,activo,observaciones,updated_at::text from promociones',
 contingentes:'select id,viaje_id,nombre,fecha_salida::text,fecha_regreso::text,activo,observaciones,updated_at::text,capacidad from contingentes'
};
async function group(client,id,lock=false){
 const row=(await client.query('select g.id,g.legacy_id,g.viaje_id,g.colegio_id,g.curso,g.division,g.estado,g.promocion_id,g.updated_at::text,v.nivel from grupos g join viajes v on v.id=g.viaje_id where g.id::text=$1 or g.legacy_id=$1'+(lock?' for update of g':''),[id])).rows[0];
 if(!row)throw fail('No encontramos ese grupo.',404);row.contingentes=(await client.query('select contingente_id from contingente_grupos where grupo_id=$1 order by contingente_id',[row.id])).rows.map(row=>row.contingente_id);return row;
}
async function metadata(){
 return transaction(async pool=>{
 const schools=await pool.query('select id,nombre,provincia,localidad,activo from colegios order by nombre');
 const trips=await pool.query("select id,nivel,destino,titulo,anio from viajes where categoria in ('estudiantil','mixto') order by titulo");
 const promotions=await pool.query(selects.promociones+' order by anio_egreso desc,nombre');
 const departures=await pool.query(selects.contingentes+' order by fecha_salida desc nulls last,nombre');
 const groups=await pool.query('select g.id,g.legacy_id,g.viaje_id,g.colegio_id,g.curso,g.division,g.estado,g.promocion_id,g.updated_at::text,v.nivel from grupos g join viajes v on v.id=g.viaje_id order by g.curso,g.division');
 const links=await pool.query('select * from contingente_grupos order by contingente_id');
 const people=await pool.query('select p.id,p.legacy_id,p.viaje_id,p.grupo_id,p.contingente_id,p.estado,p.updated_at::text,pe.nombre,pe.apellido from pasajeros p join personas pe on pe.id=p.persona_id order by pe.apellido,pe.nombre');
 return {colegios:schools.rows,viajes:trips.rows,promociones:promotions.rows.map(dto),contingentes:departures.rows.map(dto),grupos:groups.rows.map(row=>dto({...row,contingentes:links.rows.filter(link=>link.grupo_id===row.id).map(link=>link.contingente_id)})),pasajeros:people.rows.map(dto)};
 },true);
}
async function save(type,input,actor){
 if(!selects[type])throw fail('Tipo de registro no válido.');
 const candidate=input.id===undefined||input.id===null?crypto.randomUUID():input.id;if(typeof candidate!=='string'||!UUID.test(candidate))throw fail('Identificador no válido.');const id=candidate.toLowerCase();
 if(typeof input.nombre!=='string'||(input.observaciones!==undefined&&input.observaciones!==null&&typeof input.observaciones!=='string'))throw fail('Ingresá el nombre y las notas como texto.');
 const name=input.nombre.trim().normalize('NFC'),notes=input.observaciones===undefined?undefined:input.observaciones===null?'':input.observaciones.trim();if(name.length<2||name.length>150||(notes?.length||0)>5000)throw fail('Completá un nombre de 2 a 150 caracteres y notas de hasta 5.000.');
 if(typeof input.activo!=='boolean')throw fail('Indicá si el registro está activo.');
 let data;
 if(type==='promociones'){
  if(typeof input.colegioId!=='string'||!UUID.test(input.colegioId)||!['Primaria','Secundaria'].includes(input.nivel)||!Number.isInteger(input.anioEgreso)||input.anioEgreso<1900||input.anioEgreso>9999)throw fail('Elegí colegio, nivel y un año de egreso válido.');
  input={...input,colegioId:input.colegioId.toLowerCase()};
  data=[input.colegioId,input.nivel,input.anioEgreso,name,input.activo,notes];
 }else{
  if(typeof input.viajeId!=='string'||!UUID.test(input.viajeId))throw fail('Elegí un viaje estudiantil.');input={...input,viajeId:input.viajeId.toLowerCase()};const from=dated(input.fechaSalida),to=dated(input.fechaRegreso);if(from&&to&&to<from)throw fail('El regreso debe ser igual o posterior a la salida.');
  const capacity=input.capacidad;
  if(capacity!==undefined&&capacity!==null&&(!Number.isInteger(capacity)||capacity<1||capacity>100000)) {
   throw fail('Ingresá una capacidad de entre 1 y 100.000 pasajeros.');
  }
  data=[input.viajeId,name,from,to,input.activo,notes];
 }
 return transaction(async client=>{
  const old=(await client.query(selects[type]+' where id=$1 for update',[id])).rows[0];
  if((input.version??null)!==(old?version(old):null))throw fail('El registro cambió en otra sesión. Volvé a consultarlo.',409);
  data[data.length-1]=notes===undefined?(old?.observaciones||''):notes;
  if(type==='contingentes'){data[2]=data[2]===undefined?(old?.fecha_salida||null):data[2];data[3]=data[3]===undefined?(old?.fecha_regreso||null):data[3];if(data[2]&&data[3]&&data[3]<data[2])throw fail('El regreso debe ser igual o posterior a la salida.');}
  if(type==='contingentes'&&!(await client.query("select 1 from viajes where id=$1 and categoria in ('estudiantil','mixto')",[input.viajeId])).rows.length)throw fail('El viaje no corresponde al área estudiantil.');
  if(type==='promociones'){
   if(!(await client.query('select 1 from colegios where id=$1',[input.colegioId])).rows.length)throw fail('No encontramos el colegio elegido.');
   if(old&&(old.colegio_id!==input.colegioId||old.nivel!==input.nivel)&&(await client.query('select 1 from grupos where promocion_id=$1 limit 1',[id])).rows.length)throw fail('La promoción ya tiene grupos. Conservá su colegio y nivel para no cambiar su pertenencia.');
   await client.query('insert into promociones(id,colegio_id,nivel,anio_egreso,nombre,activo,observaciones) values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set colegio_id=excluded.colegio_id,nivel=excluded.nivel,anio_egreso=excluded.anio_egreso,nombre=excluded.nombre,activo=excluded.activo,observaciones=excluded.observaciones',[id,...data]);
  }else{
   if(old&&old.viaje_id!==input.viajeId&&(await client.query('select 1 from contingente_grupos where contingente_id=$1 limit 1',[id])).rows.length)throw fail('La salida ya tiene grupos. No se cambia su viaje: creá otra salida.');
   await client.query('insert into contingentes(id,viaje_id,nombre,fecha_salida,fecha_regreso,activo,observaciones,capacidad) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do update set viaje_id=excluded.viaje_id,nombre=excluded.nombre,fecha_salida=excluded.fecha_salida,fecha_regreso=excluded.fecha_regreso,activo=excluded.activo,observaciones=excluded.observaciones,capacidad=excluded.capacidad',[id,...data,input.capacidad===undefined?old?.capacidad??null:input.capacidad]);
  }
  await audit(client,type==='promociones'?'promocion':'contingente',id,old?'editar':'crear',actor);return {creado:!old,registro:dto((await client.query(selects[type]+' where id=$1',[id])).rows[0])};
 });
}
async function linkGroup(id,input,actor){
 if(!Object.hasOwn(input,'promocionId'))throw fail('Indicá la promoción o elegí explícitamente sin promoción.');
 const promotionId=nullableId(input.promocionId,'Identificador de promoción');
 if(!Array.isArray(input.contingentes)||input.contingentes.length>100||input.contingentes.some(id=>typeof id!=='string'||!UUID.test(id)))throw fail('Elegí las salidas para este grupo.');
 const destinations=[...new Set(input.contingentes.map(id=>id.toLowerCase()))].sort();
 return transaction(async client=>{
  const current=await group(client,id,true);if(input.version!==version(current))throw fail('El grupo cambió. Volvé a consultarlo antes de vincularlo.',409);
  if(promotionId){const promotion=(await client.query('select * from promociones where id=$1 for share',[promotionId])).rows[0];if(!promotion||promotion.colegio_id!==current.colegio_id||promotion.nivel.toLowerCase()!==String(current.nivel||'').toLowerCase())throw fail('La promoción debe corresponder al colegio y nivel del grupo.');}
  for(const target of destinations){const row=(await client.query('select viaje_id from contingentes where id=$1 for share',[target])).rows[0];if(!row||row.viaje_id!==current.viaje_id)throw fail('Todas las salidas elegidas deben corresponder al viaje del grupo.');}
  const removed=current.contingentes.filter(id=>!destinations.includes(id));
  if(removed.length&&(await client.query('select 1 from pasajeros where grupo_id=$1 and contingente_id=any($2::uuid[]) limit 1',[current.id,removed])).rows.length)throw fail('Hay pasajeros asignados a una salida que querés quitar. Reasignalos primero.');
  await client.query('update grupos set promocion_id=$2 where id=$1',[current.id,promotionId||null]);
  for(const target of destinations)await client.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3) on conflict do nothing',[target,current.id,current.viaje_id]);
  for(const target of removed)await client.query('delete from contingente_grupos where grupo_id=$1 and contingente_id=$2',[current.id,target]);
  await audit(client,'grupo_academico',current.id,'vincular',actor,{promocion_id:promotionId||null,contingentes:destinations});return dto(await group(client,current.id));
 });
}
async function assignPassenger(id,input,actor){
 if(!Object.hasOwn(input,'contingenteId'))throw fail('Indicá una salida o elegí explícitamente sin asignar.');
 const departureId=nullableId(input.contingenteId,'Identificador de salida');
 return transaction(async client=>{
  const row=(await client.query('select p.id,p.legacy_id,p.viaje_id,p.grupo_id,p.contingente_id,p.estado,p.updated_at::text,pe.nombre,pe.apellido from pasajeros p join personas pe on pe.id=p.persona_id where p.id::text=$1 or p.legacy_id=$1 for update of p',[id])).rows[0];if(!row)throw fail('No encontramos ese pasajero.',404);
  if(input.version!==version(row))throw fail('El pasajero cambió. Volvé a consultarlo.',409);
  if(departureId){const departure=(await client.query('select c.* from contingentes c join contingente_grupos cg on cg.contingente_id=c.id where c.id=$1 and cg.grupo_id=$2 and cg.viaje_id=$3 for share of c',[departureId,row.grupo_id,row.viaje_id])).rows[0];if(!departure)throw fail('La salida debe estar vinculada al grupo y viaje de este pasajero.');if(!departure.activo&&row.contingente_id!==departureId)throw fail('La salida está inactiva. Reactivala antes de asignar nuevos pasajeros.');}
  await client.query('update pasajeros set contingente_id=$2 where id=$1',[row.id,departureId||null]);await audit(client,'salida_pasajero',row.id,'asignar',actor,{contingente_id:departureId||null});const current=(await client.query('select p.id,p.legacy_id,p.viaje_id,p.grupo_id,p.contingente_id,p.estado,p.updated_at::text,pe.nombre,pe.apellido from pasajeros p join personas pe on pe.id=p.persona_id where p.id=$1',[row.id])).rows[0];return {asignado:true,pasajero:dto(current)};
 });
}
const fold=expression=>`lower(translate(${expression},'ÁÉÍÓÚÜáéíóúü','AEIOUUaeiouu'))`;

function pendingDocuments(passenger) {
 return `(${passenger}.documentacion_estado='rechazada'
  or (${passenger}.documentacion_estado is distinct from 'completa' and coalesce(cardinality(ci.requisitos),0)=0)
  or exists (
    select 1 from unnest(ci.requisitos) as requisito(tipo)
    where not exists (
      select 1 from documentos doc where doc.pasajero_id=${passenger}.id
        and doc.tipo_documento=requisito.tipo and doc.nombre_original is not null and doc.estado='aprobado'
    )
  ))`;
}

async function departureDirectory(params) {
 const query=(params.get('q')||'').trim(),mode=params.get('estado')||'proximas';
 const exporting=params.get('exportar')||'';
 // La exportación trae todo lo filtrado; el tope evita una consulta sin límite.
 const offset=Number(params.get('offset')||0),size=exporting?2000:20;
 const from=dated(params.get('desde')),until=dated(params.get('hasta'));
 const missing=params.get('sin')||'';
 if (query.length>100 || !['proximas','todas','inactivas'].includes(mode) || !['','1'].includes(exporting) || !['','transporte','alojamiento','coordinacion'].includes(missing) ||
     !Number.isInteger(offset)||offset<0||offset>100000 || (from&&until&&from>until)) throw fail('Revisá los filtros de salidas.');
 const needle=fold('$1');
 const filtered=`select c.id,c.nombre,c.fecha_salida::text,c.fecha_regreso::text,c.activo,c.capacidad,
      v.titulo,v.destino,v.estado as estado_viaje
    from contingentes c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    where ($1='' or strpos(${fold("concat_ws(' ',c.nombre,v.titulo,v.destino)")},${needle})>0
      or exists (
        select 1 from contingente_grupos cg
        join grupos g on g.id=cg.grupo_id
        join colegios co on co.id=g.colegio_id
        where cg.contingente_id=c.id and strpos(${fold('co.nombre')},${needle})>0
      ))
      and ($2='todas' or ($2='inactivas' and (not c.activo or v.estado='inactivo'))
        or ($2='proximas' and c.activo and v.estado<>'inactivo'
          and c.fecha_salida>=(now() at time zone 'America/Argentina/Cordoba')::date))
      and ($3::date is null or c.fecha_salida>=$3)
      and ($4::date is null or c.fecha_salida<=$4)
      and ($5='' or btrim(coalesce((
        select case $5 when 'transporte' then l.transporte when 'alojamiento' then l.alojamiento else l.coordinacion end
        from logistica_contingentes l where l.contingente_id=c.id order by l.revision desc limit 1
      ),''))='')`;
 const corte=new Date().toISOString();
 return transaction(async client=>{
  const values=[query,mode,from,until,missing];
  const {rows}=await client.query(`with pagina as (
    ${filtered} order by c.fecha_salida nulls last,c.id limit $6 offset $7
  )
  select pagina.*,ocupacion.*,logistica.itinerario,coalesce(logistica.transporte,'') as transporte,
    coalesce(logistica.alojamiento,'') as alojamiento,coalesce(logistica.coordinacion,'') as coordinacion
  from pagina cross join lateral (
    select count(*)::int as pasajeros,
      count(*) filter(where p.estado='activo')::int as activos,
      count(*) filter(where p.estado='activo' and (
        p.ficha_medica_estado is distinct from 'cargada' or ${pendingDocuments('p')}
      ))::int as pendientes
    from pasajeros p left join contratos_informacion ci on ci.contrato_id=p.contrato_id
    where p.contingente_id=pagina.id
  ) ocupacion left join lateral (
    select l.itinerario,l.transporte,l.alojamiento,l.coordinacion from logistica_contingentes l
    where l.contingente_id=pagina.id order by l.revision desc limit 1
  ) logistica on true order by pagina.fecha_salida nulls last,pagina.id`,[...values,size+1,offset]);
  const {rows:destinos}=await client.query(`with filtradas as (${filtered})
    select f.destino,count(distinct f.id)::int as salidas,count(p.id)::int as activos
    from filtradas f left join pasajeros p on p.contingente_id=f.id and p.estado='activo'
    group by f.destino order by f.destino`,values);
  const salidas=rows.slice(0,size).map(({itinerario,...row})=>({
    ...row,logistica:itinerario===null?'sin_ficha':itinerario.some(activity=>outsideDepartureDates(activity,row))?'revisar_fechas':'cargada'
  }));
  return {corte,salidas,siguiente:rows.length>size?offset+size:null,destinos};
 },true);
}

// Control previo de cada pasajero: el padrón paginado y la lista autorizada usan el mismo cálculo.
async function controlDeparture(client,departureId) {
  const departure=(await client.query(`select c.id,c.nombre,(c.activo and v.estado<>'inactivo') as activo,c.fecha_salida::text,v.titulo
    from contingentes c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto') where c.id=$1`,[departureId])).rows[0];
  if (!departure) throw fail('No encontramos esa salida.',404);
  return departure;
}
async function controlRows(client,departureId,query,pending,limit,offset,documentNumber) {
 const needle = fold('$2');
 return (await client.query(`select pax.id,pax.estado,pax.documentacion_estado,pax.ficha_medica_estado,
    pe.nombre,pe.apellido,co.nombre as colegio,g.curso,g.division,ctr.codigo_contrato,
    ci.revision as revision_documental,coalesce(to_jsonb(ci.requisitos),'[]'::jsonb) as requisitos,
    ca.id is not null as cuenta_confirmada,doc_control.pendiente as documentacion_pendiente
    from pasajeros pax join personas pe on pe.id=pax.persona_id
    left join grupos g on g.id=pax.grupo_id left join colegios co on co.id=g.colegio_id
    left join contratos ctr on ctr.id=pax.contrato_id
    left join contratos_informacion ci on ci.contrato_id=ctr.id
    left join cuentas_pasajeros_vigentes ca on ca.pasajero_id=pax.id
    cross join lateral (select ${pendingDocuments('pax')} as pendiente) doc_control
    where pax.contingente_id=$1 and (
      $2='' or strpos(${fold("concat_ws(' ',pe.nombre,pe.apellido,pe.numero_documento,co.nombre,g.curso,g.division,ctr.codigo_contrato)")},${needle})>0
      or ($6<>'' and pe.numero_documento=$6)
    )
    and ($3='' or ($3='medica' and pax.ficha_medica_estado is distinct from 'cargada')
      or ($3='general' and doc_control.pendiente)
      or ($3='previa' and pax.estado='activo' and (
        pax.ficha_medica_estado is distinct from 'cargada' or doc_control.pendiente)))
    order by lower(pe.apellido),lower(pe.nombre),pax.id limit $4 offset $5`,[departureId,query,pending,limit,offset,documentNumber])).rows;
}
async function controlPassengers(client,departure,page,{showAmounts=true}={}) {
 const accounts = require('./student-accounts');
 const {documentStatuses} = require('./contract-information');
 const today = require('./student-delinquency').todayInCordoba();
  const files = page.length ? (await client.query(`select pasajero_id,tipo_documento,estado from documentos
    where pasajero_id=any($1::uuid[]) and nombre_original is not null`,[page.map(row=>row.id)])).rows : [];
  const passengers = [];
  const policiesByContract = new Map();
  for (const row of page) {
   const requirements = documentStatuses(row.requisitos,files.filter(file=>file.pasajero_id===row.id));
   const account = row.cuenta_confirmada ? await accounts.summaryWithClient(client,row.id,today,{policiesByContract}) : null;
   const {requisitos,cuenta_confirmada,documentacion_pendiente,...identity} = row;
   const financial = account?.mora?.estado || 'sin_cuenta';
   const blockers = [];
   if (!departure.activo) blockers.push('salida_inactiva');
   if (row.estado!=='activo') blockers.push(row.estado==='baja'?'pasajero_baja':'inscripcion_inactiva');
   if (['suspendido','pendiente_rehabilitacion'].includes(financial)) blockers.push('caja');
   const reviews = [];
   if (!departure.fecha_salida) reviews.push('sin_fecha');
   if (financial==='sin_cuenta') reviews.push('cuenta');
   if (financial==='sin_regla') reviews.push('sin_regla_mora');
   if (financial==='calendario_incompleto') reviews.push('calendario_mora_incompleto');
   if (row.ficha_medica_estado!=='cargada') reviews.push('ficha_medica');
   if (documentacion_pendiente) reviews.push('documentacion');
   passengers.push({...identity,requisitos:requirements,estado_financiero:financial,
     saldo_centavos:showAmounts?account?.saldo_centavos??null:null, vencido_centavos:showAmounts?account?.mora?.vencido_centavos??null:null,
     control:blockers.length?'bloqueado':reviews.length?'requiere_revision':'sin_bloqueo_registrado',
     motivos_control:[...blockers,...reviews]});
  }
  return passengers;
}
async function departureControl(departureId,params,{showAmounts=true}={}) {
 if (!UUID.test(departureId)) throw fail('Salida no válida.');
 const offsetText = params.get('offset') || '0';
 const query = (params.get('q') || '').trim();
 const pending = params.get('pendiente') || '';
 if (!/^\d{1,6}$/.test(offsetText) || query.length>100 || !['','medica','general','previa'].includes(pending)) throw fail('Revisá la búsqueda de pasajeros.');
 const offset = Number(offsetText), pageSize = 20;
 const documentNumber = /^[0-9. -]+$/.test(query) ? query.replace(/\D/g,'') : '';
 return transaction(async client=>{
  const departure = await controlDeparture(client,departureId);
  const rows = await controlRows(client,departureId,query,pending,pageSize+1,offset,documentNumber);
  const next = rows.length>pageSize ? offset+pageSize : null;
  const passengers = await controlPassengers(client,departure,rows.slice(0,pageSize),{showAmounts});
  return {salida:departure,pasajeros:passengers,siguiente:next};
 },true);
}
async function logisticsDeparture(client,id,lock=false) {
 if (!UUID.test(id)) throw fail('Salida no válida.');
 const {rows:[departure]}=await client.query(`select c.id,c.nombre,c.fecha_salida::text,c.fecha_regreso::text,v.titulo
   from contingentes c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
   where c.id=$1`+(lock?' for update of c':''),[id]);
 if (!departure) throw fail('No encontramos esa salida.',404);
 return departure;
}

function outsideDepartureDates(activity,departure) {
 return (departure.fecha_salida && activity.fecha<departure.fecha_salida) ||
   (departure.fecha_regreso && activity.fecha>departure.fecha_regreso);
}

async function logistics(id) {
 return transaction(async client=>{
  const salida=await logisticsDeparture(client,id);
  const {rows:revisiones}=await client.query(`select revision,transporte,alojamiento,coordinacion,itinerario,actor,creada_en
   from logistica_contingentes where contingente_id=$1 order by revision desc limit 30`,[id]);
  const fueraDeFecha=(revisiones[0]?.itinerario||[]).filter(activity=>outsideDepartureDates(activity,salida)).length;
  return {salida,revisiones,fueraDeFecha};
 },true);
}

function logisticsText(value,max) {
 if (typeof value!=='string' || value.trim().length>max) throw fail('Revisá el largo de los datos de logística.');
 return value.trim();
}

function normalizeLogistics(input) {
 if (!UUID.test(input?.id||'') || !Number.isInteger(input.revision) || input.revision<0 ||
   !Array.isArray(input.itinerario) || input.itinerario.length>50) throw fail('Revisá la versión y las actividades del itinerario.');
 const itinerary=input.itinerario.map(item=>{
  const fecha=dated(item?.fecha),hora=item?.hora||'',actividad=logisticsText(item?.actividad,300);
  if (!fecha || actividad.length<3 || (hora && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hora))) {
   throw fail('Cada actividad necesita fecha, una descripción y una hora válida si la indicás.');
  }
  return {fecha,hora,actividad};
 }).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.hora.localeCompare(b.hora));
 return {transporte:logisticsText(input.transporte,2000),alojamiento:logisticsText(input.alojamiento,2000),
  coordinacion:logisticsText(input.coordinacion,2000),itinerario:itinerary};
}

async function saveLogistics(id,input,actor) {
 const data=normalizeLogistics(input);
 return transaction(async client=>{
  const departure=await logisticsDeparture(client,id,true);
  const {rows:[prior]}=await client.query('select * from logistica_contingentes where id=$1',[input.id]);
  if (prior) {
   const sameItinerary=prior.itinerario.length===data.itinerario.length && prior.itinerario.every((item,i)=>
    ['fecha','hora','actividad'].every(key=>item[key]===data.itinerario[i][key]));
   if (prior.contingente_id===id && prior.revision===input.revision+1 && prior.actor===actor &&
     prior.transporte===data.transporte && prior.alojamiento===data.alojamiento &&
     prior.coordinacion===data.coordinacion && sameItinerary) return {revision:prior.revision,creada:false};
   throw fail('El identificador ya corresponde a otra revisión de logística.',409);
  }
  if (data.itinerario.some(row=>outsideDepartureDates(row,departure))) throw fail('El itinerario debe quedar dentro de las fechas de la salida.');
  const {rows:[latest]}=await client.query(`select revision from logistica_contingentes
    where contingente_id=$1 order by revision desc limit 1`,[id]);
  if ((latest?.revision||0)!==input.revision) throw fail('La ficha logística cambió. Volvé a consultarla antes de guardar.',409);
  const revision=input.revision+1;
  const inserted=(await client.query(`insert into logistica_contingentes
    (id,contingente_id,revision,transporte,alojamiento,coordinacion,itinerario,actor)
    values($1,$2,$3,$4,$5,$6,$7::jsonb,$8) on conflict do nothing returning id`,
    [input.id,id,revision,data.transporte,data.alojamiento,data.coordinacion,JSON.stringify(data.itinerario),actor])).rows[0];
  if (!inserted) throw fail('El identificador ya corresponde a otra revisión de logística.',409);
  await audit(client,'contingente',id,'actualizar_logistica',actor,{revision});
  return {revision,creada:true};
 });
}

// Lista autorizada (plan maestro p. 22): foto de los pasajeros activos con su control previo.
// Autorizar no cambia ningún estado ni concede excepciones: solo registra quién, cuándo y qué quedó pendiente.
const LIST_LIMIT=5000;
async function currentList(client,departureId) {
 const departure=await controlDeparture(client,departureId);
 const rows=(await controlRows(client,departureId,'','',LIST_LIMIT,0,'')).filter(row=>row.estado==='activo');
 const passengers=await controlPassengers(client,departure,rows,{showAmounts:false});
 return {departure,actuales:passengers.map(({id,apellido,nombre,control,motivos_control})=>({id,apellido,nombre,control,motivos_control}))};
}
const latestList=async(client,departureId)=>(await client.query(`select id,revision,pasajeros,pendientes,observaciones,actor,creada_en
 from autorizaciones_lista_contingente where contingente_id=$1 order by revision desc limit 1`,[departureId])).rows[0]||null;
const sameIds=(a,b)=>{const ids=new Set(a.map(row=>row.id));return a.length===b.length && b.every(row=>ids.has(row.id));};

async function departureList(departureId) {
 if (!UUID.test(departureId)) throw fail('Salida no válida.');
 return transaction(async client=>{
  const {departure,actuales}=await currentList(client,departureId);
  const autorizacion=await latestList(client,departureId);
  return {salida:departure,autorizacion,vigente:autorizacion?sameIds(autorizacion.pasajeros,actuales):null,actuales};
 },true);
}

async function authorizeDepartureList(departureId,input,actor) {
 if (!UUID.test(departureId)) throw fail('Salida no válida.');
 const observations=typeof input?.observaciones==='string'?input.observaciones.trim():null;
 if (!input || !UUID.test(String(input.id)) || !Number.isInteger(input.revision) || input.revision<0 ||
   input.confirmada!==true || observations===null || observations.length>2000) throw fail('Confirmá la revisión de la lista antes de autorizarla.');
 return transaction(async client=>{
  await logisticsDeparture(client,departureId,true);
  const {rows:[prior]}=await client.query('select * from autorizaciones_lista_contingente where id=$1',[input.id]);
  if (prior) {
   if (prior.contingente_id===departureId && prior.revision===input.revision+1 && prior.actor===actor && prior.observaciones===observations)
    return {autorizacion:prior,creada:false};
   throw fail('El identificador ya corresponde a otra autorización.',409);
  }
  const latest=await latestList(client,departureId);
  if ((latest?.revision||0)!==input.revision) throw fail('La lista ya fue autorizada por otra persona. Volvé a consultarla.',409);
  const {actuales}=await currentList(client,departureId);
  const pending=actuales.filter(row=>row.control!=='sin_bloqueo_registrado').length;
  if (pending && observations.length<3) throw fail('Hay pasajeros con pendientes: escribí una observación sobre cómo se resuelven.');
  const {rows:[row]}=await client.query(`insert into autorizaciones_lista_contingente
    (id,contingente_id,revision,pasajeros,pendientes,observaciones,actor) values($1,$2,$3,$4::jsonb,$5,$6,$7)
    on conflict do nothing returning id,revision,pasajeros,pendientes,observaciones,actor,creada_en`,
    [input.id,departureId,input.revision+1,JSON.stringify(actuales),pending,observations,actor]);
  if (!row) throw fail('La lista ya fue autorizada por otra persona. Volvé a consultarla.',409);
  await audit(client,'contingente',departureId,'autorizar_lista',actor,{revision:row.revision,pasajeros:actuales.length,pendientes:pending});
  return {autorizacion:row,creada:true};
 });
}

module.exports={metadata,save,linkGroup,assignPassenger,departureControl,departureDirectory,logistics,saveLogistics,departureList,authorizeDepartureList};
