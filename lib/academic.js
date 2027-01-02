// Organización académica y operativa; no cambia contratos ni importes.
const crypto=require('node:crypto');const db=require('./db');const {version}=require('./admin-write');const {fold}=require('./search-fold');
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const nullableId=(value,label)=>{if(value===null||value===undefined||value==='')return null;if(typeof value!=='string'||!UUID.test(value))throw fail(label+' no válido.');return value.toLowerCase();};
const dated=key=>{if(key===undefined)return undefined;if(key===null||key==='')return null;if(typeof key!=='string')throw fail('Ingresá fechas válidas.');const value=key;if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number(value.slice(0,4))<1||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw fail('Ingresá fechas válidas.');return value;};
const dto=row=>({...row,_version:version(row)});
async function transaction(run,readOnly=false){const client=await db.getPool().connect();try{await client.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');const result=await run(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
async function audit(client,entity,id,action,actor,details={}){await client.query('insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5::jsonb)',[entity,id,action,actor,JSON.stringify(details)]);}
const selects={
 promociones:'select id,colegio_id,nivel,anio_egreso,nombre,activo,observaciones,updated_at::text from promociones',
 contingentes:'select id,viaje_id,nombre,fecha_salida::text,fecha_regreso::text,activo,observaciones,updated_at::text,capacidad,cerrado_at::text from contingentes'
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
  if(old?.cerrado_at)throw fail('La salida ya fue cerrada.',409);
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
  const added=destinations.filter(id=>!current.contingentes.includes(id));
  const removed=current.contingentes.filter(id=>!destinations.includes(id));
  const changed=[...added,...removed].sort();
  if(changed.length){
   const {rows}=await client.query(`select id,viaje_id,cerrado_at from contingentes
     where id=any($1::uuid[]) order by id for share`,[changed]);
   if(rows.length!==changed.length||rows.some(row=>row.viaje_id!==current.viaje_id))
    throw fail('Todas las salidas elegidas deben corresponder al viaje del grupo.');
   if(rows.some(row=>row.cerrado_at)) throw fail('Las salidas cerradas conservan sus grupos vinculados.',409);
  }
  if(removed.length&&(await client.query('select 1 from pasajeros where grupo_id=$1 and contingente_id=any($2::uuid[]) limit 1',[current.id,removed])).rows.length)throw fail('Hay pasajeros asignados a una salida que querés quitar. Reasignalos primero.');
  await client.query('update grupos set promocion_id=$2 where id=$1',[current.id,promotionId||null]);
  for(const target of added)await client.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3) on conflict do nothing',[target,current.id,current.viaje_id]);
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
  if(row.contingente_id && row.contingente_id!==departureId){
   const {rows:[previous]}=await client.query('select cerrado_at from contingentes where id=$1 for share',[row.contingente_id]);
   if(previous?.cerrado_at)throw fail('La salida está cerrada y conserva sus pasajeros.',409);
  }
  if(departureId){const departure=(await client.query('select c.* from contingentes c join contingente_grupos cg on cg.contingente_id=c.id where c.id=$1 and cg.grupo_id=$2 and cg.viaje_id=$3 for share of c',[departureId,row.grupo_id,row.viaje_id])).rows[0];if(!departure)throw fail('La salida debe estar vinculada al grupo y viaje de este pasajero.');if(!departure.activo&&row.contingente_id!==departureId)throw fail('La salida está inactiva. Reactivala antes de asignar nuevos pasajeros.');}
  await client.query('update pasajeros set contingente_id=$2 where id=$1',[row.id,departureId||null]);await audit(client,'salida_pasajero',row.id,'asignar',actor,{contingente_id:departureId||null});const current=(await client.query('select p.id,p.legacy_id,p.viaje_id,p.grupo_id,p.contingente_id,p.estado,p.updated_at::text,pe.nombre,pe.apellido from pasajeros p join personas pe on pe.id=p.persona_id where p.id=$1',[row.id])).rows[0];return {asignado:true,pasajero:dto(current)};
 });
}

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
 const offset=Number(params.get('offset')||0),size=20;
 const exporting=params.get('exportar')==='1';
 const alerts=params.get('alertas')==='1';
 const from=dated(params.get('desde')),until=dated(params.get('hasta'));
 const school=params.get('colegio')||null,season=params.get('temporada')||null;
 if((school&&!UUID.test(school))||(season&&!/^(19|20|21)\d{2}$/.test(season))) throw fail('Revisá el colegio y la temporada.');
 if (query.length>100 || !['proximas','todas','inactivas'].includes(mode) ||
     !Number.isInteger(offset)||offset<0||offset>100000 || (from&&until&&from>until)) throw fail('Revisá los filtros de salidas.');
 const missing=params.get('sin')||'';
 const logisticsFields={transporte:'tiene_transporte',hoteleria:'tiene_hoteleria',coordinadores:'tiene_coordinadores'};
 if(missing&&!Object.hasOwn(logisticsFields,missing)) throw fail('Revisá el filtro de logística.');
 const missingField=missing?logisticsFields[missing]:null;
 const needle=fold('$1');
 const filtered=`select c.id,c.nombre,c.fecha_salida::text,c.fecha_regreso::text,c.activo,c.capacidad,
      v.titulo,v.destino,v.anio as temporada,v.estado as estado_viaje,c.cerrado_at::text,
      coalesce(preparacion.tiene_transporte,false) as tiene_transporte,
      coalesce(preparacion.tiene_hoteleria,false) as tiene_hoteleria,
      coalesce(preparacion.tiene_coordinadores,false) as tiene_coordinadores
    from contingentes c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
    left join lateral (
      select (nullif(btrim(l.transporte),'') is not null or l.proveedor_transporte_id is not null
          or jsonb_array_length(l.vehiculos)>0) as tiene_transporte,
        (nullif(btrim(l.alojamiento),'') is not null or l.proveedor_alojamiento_id is not null
          or l.reserva_alojamiento is not null or jsonb_array_length(l.habitaciones)>0) as tiene_hoteleria,
        (nullif(btrim(l.coordinacion),'') is not null or jsonb_array_length(l.coordinadores)>0) as tiene_coordinadores
      from logistica_contingentes l where l.contingente_id=c.id order by l.revision desc limit 1
    ) preparacion on true
    where ${missingField?`not coalesce(preparacion.${missingField},false) and `:''}($1='' or strpos(${fold("concat_ws(' ',c.nombre,v.titulo,v.destino)")},${needle})>0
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
      and ($5::uuid is null or exists (
        select 1 from contingente_grupos cg join grupos g on g.id=cg.grupo_id
        where cg.contingente_id=c.id and g.colegio_id=$5
      ))
      and ($6::int is null or v.anio=$6)`;
 return transaction(async client=>{
  const values=[query,mode,from,until,school,season];
  const schoolPassengers=`($5::uuid is null or exists(select 1 from grupos g where g.id=p.grupo_id and g.colegio_id=$5))`;
  const details=`select pagina.*,ocupacion.*,logistica.itinerario,logistica.reserva_alojamiento
    from pagina cross join lateral (
      select count(*)::int as pasajeros,
        count(*) filter(where p.estado='activo')::int as activos,
        count(*) filter(where p.estado='activo' and (
          p.ficha_medica_estado is distinct from 'cargada' or ${pendingDocuments('p')}
        ))::int as pendientes
      from pasajeros p left join contratos_informacion ci on ci.contrato_id=p.contrato_id
      where p.contingente_id=pagina.id and ${schoolPassengers}
    ) ocupacion left join lateral (
      select l.itinerario,l.reserva_alojamiento from logistica_contingentes l
      where l.contingente_id=pagina.id order by l.revision desc limit 1
    ) logistica on true`;
  const alertsSource=`with pagina as (${filtered}), con_detalle as (${details}), alertas as (
    select d.* from con_detalle d where d.activo and d.estado_viaje<>'inactivo' and d.cerrado_at is null
      and (d.pendientes>0 or ($5::uuid is null and d.activos>d.capacidad)
        or exists(select 1 from jsonb_array_elements(d.itinerario) item
          where item->>'fecha'<d.fecha_salida or item->>'fecha'>d.fecha_regreso)
        or exists(select 1 from (values (d.reserva_alojamiento->>'ingreso'),(d.reserva_alojamiento->>'egreso')) fecha(valor)
          where fecha.valor<d.fecha_salida or fecha.valor>d.fecha_regreso))
  )`;
  const ordered=' order by fecha_salida nulls last,id limit $7 offset $8';
  const source=alerts?`${alertsSource} select * from alertas${ordered}`
    :`with pagina as (${filtered} order by c.fecha_salida nulls last,c.id limit $7 offset $8)
      ${details} order by pagina.fecha_salida nulls last,pagina.id`;
  const {rows}=await client.query(source,[...values,exporting?10001:size+1,exporting?0:offset]);
  const salidas=(exporting?rows:rows.slice(0,size)).map(({itinerario,reserva_alojamiento,...row})=>({
    ...row,logistica:itinerario===null?'sin_ficha':
      (itinerario.some(activity=>outsideDepartureDates(activity,row))||outsideBookingDates(reserva_alojamiento,row))?'revisar_fechas':'cargada'
  }));
  if(exporting&&rows.length>10000) throw fail('Acotá los filtros para exportar hasta 10.000 salidas.');
  const includeSummary=!exporting||params.get('resumen')==='1';
  const {rows:destinos}=!includeSummary?{rows:[]}:await client.query(alerts?`${alertsSource}
    select destino,count(*)::int as salidas,sum(activos)::int as activos from alertas group by destino order by destino`
    :`with filtradas as (${filtered})
    select f.destino,count(distinct f.id)::int as salidas,count(p.id)::int as activos
    from filtradas f left join pasajeros p on p.contingente_id=f.id and p.estado='activo' and ${schoolPassengers}
    group by f.destino order by f.destino`,values);
  if(exporting){
    const {rows:[selected]}=school?await client.query('select nombre from colegios where id=$1',[school]):{rows:[]};
    return {salidas,colegio:selected?.nombre??null,...(includeSummary?{destinos}:{})};
  }
  const {rows:colegios}=await client.query(`select co.id,co.nombre from colegios co where exists (
    select 1 from grupos g join contingente_grupos cg on cg.grupo_id=g.id where g.colegio_id=co.id
  ) order by lower(co.nombre),co.id`);
  const {rows:temporadas}=await client.query(`select distinct v.anio from viajes v join contingentes c on c.viaje_id=v.id
    where v.categoria in ('estudiantil','mixto') and v.anio between 1900 and 2199 order by v.anio desc`);
  return {salidas,siguiente:rows.length>size?offset+size:null,destinos,colegios,temporadas};
 },true);
}

async function departureControl(departureId,params,options) {
 return transaction(client=>departureControlWithClient(client,departureId,params,options),true);
}

async function departureControlWithClient(client,departureId,params,{showAmounts=true,exportList=false,fullActiveList=false}={}) {
 if (!UUID.test(departureId)) throw fail('Salida no válida.');
 const offsetText = params.get('offset') || '0';
 const query = (params.get('q') || '').trim();
 const pending = params.get('pendiente') || '';
 if (!/^\d{1,6}$/.test(offsetText) || query.length>100 || !['','medica','general','previa'].includes(pending)) throw fail('Revisá la búsqueda de pasajeros.');
 const offset = exportList || fullActiveList ? 0 : Number(offsetText);
 const pageSize = fullActiveList ? null : exportList ? 1000 : 20;
 const documentNumber = /^[0-9. -]+$/.test(query) ? query.replace(/\D/g,'') : '';
 const needle = fold('$2');
 const accounts = require('./student-accounts');
 const {documentStatuses} = require('./contract-information');
 const today = require('./student-delinquency').todayInCordoba();
  const departure = (await client.query(`select c.id,c.nombre,(c.activo and v.estado<>'inactivo') as activo,c.fecha_salida::text,c.fecha_regreso::text,c.cerrado_at::text,v.titulo
    from contingentes c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto') where c.id=$1`,[departureId])).rows[0];
  if (!departure) throw fail('No encontramos esa salida.',404);
  const rows = (await client.query(`select pax.id,pax.estado,pax.documentacion_estado,pax.ficha_medica_estado,
    pe.nombre,pe.apellido,co.nombre as colegio,g.curso,g.division,ctr.codigo_contrato,
    ci.revision as revision_documental,coalesce(to_jsonb(ci.requisitos),'[]'::jsonb) as requisitos,
    case when ca.id is not null then to_jsonb(ca) || jsonb_build_object('total_centavos',ca.total_centavos::text) end as cuenta,
    doc_control.pendiente as documentacion_pendiente
    from pasajeros pax join personas pe on pe.id=pax.persona_id
    left join grupos g on g.id=pax.grupo_id left join colegios co on co.id=g.colegio_id
    left join contratos ctr on ctr.id=pax.contrato_id
    left join contratos_informacion ci on ci.contrato_id=ctr.id
    left join cuentas_pasajeros_vigentes ca on ca.pasajero_id=pax.id
    cross join lateral (select ${pendingDocuments('pax')} as pendiente) doc_control
    where pax.contingente_id=$1 and ($7::boolean=false or pax.estado='activo') and (
      $2='' or strpos(${fold("concat_ws(' ',pe.nombre,pe.apellido,pe.numero_documento,co.nombre,g.curso,g.division,ctr.codigo_contrato)")},${needle})>0
      or ($6<>'' and pe.numero_documento=$6)
    )
    and ($3='' or ($3='medica' and pax.ficha_medica_estado is distinct from 'cargada')
      or ($3='general' and doc_control.pendiente)
      or ($3='previa' and pax.estado='activo' and (
        pax.ficha_medica_estado is distinct from 'cargada' or doc_control.pendiente)))
    order by lower(pe.apellido),lower(pe.nombre),pax.id limit $4 offset $5`,[departureId,query,pending,pageSize===null ? null : pageSize+1,offset,documentNumber,fullActiveList])).rows;
  if(exportList && rows.length>pageSize) throw fail('Acotá la búsqueda para descargar hasta 1.000 pasajeros.',400);
  const next = pageSize!==null && rows.length>pageSize ? offset+pageSize : null;
  const page = pageSize===null ? rows : rows.slice(0,pageSize);
  const files = page.length ? (await client.query(`select pasajero_id,tipo_documento,estado from documentos
    where pasajero_id=any($1::uuid[]) and nombre_original is not null`,[page.map(row=>row.id)])).rows : [];
  const filesByPassenger = new Map(page.map(row=>[row.id,[]]));
  for (const file of files) filesByPassenger.get(file.pasajero_id).push(file);
  const passengers = [];
  const policiesByContract = new Map();
  const {quotasByAccount,paidByAccount}=await accounts.loadAccountBalances(client,page.flatMap(row=>row.cuenta?[row.cuenta]:[]));
  for (const row of page) {
   const requirements = documentStatuses(row.requisitos,filesByPassenger.get(row.id));
   const {requisitos,cuenta,documentacion_pendiente,...identity} = row;
   const account = cuenta ? await accounts.summaryWithClient(client,row.id,today,{policiesByContract,precarga:{
    pasajero:{id:row.id,estado:row.estado},cuenta,
    cuotas:quotasByAccount.get(cuenta.id)??[],pagado:paidByAccount.get(cuenta.id)??'0'
   }}) : null;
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
     saldo_centavos:showAmounts?account?.saldo_centavos??null:null, vencido_centavos:showAmounts&&account?.mora?.vencido_centavos!=null
       ?String(account.cuotas.reduce((sum,quota)=>quota.estado==='vencida'?sum+BigInt(quota.a_pagar_centavos):sum,0n)):null,
     control:blockers.length?'bloqueado':reviews.length?'requiere_revision':'sin_bloqueo_registrado',
     motivos_control:[...blockers,...reviews]});
  }
  return {salida:{...departure,puede_cerrar:departure.activo && Boolean(departure.fecha_regreso && departure.fecha_regreso<today)},pasajeros:passengers,siguiente:next};

}

const listFingerprint=rows=>crypto.createHash('sha256').update(JSON.stringify(rows.map(row=>
 [row.id,row.nombre,row.apellido,row.control,row.motivos_control]))).digest('hex');

async function prepareDepartureList(client,id) {
 const {salida,pasajeros}=await departureControlWithClient(client,id,new URLSearchParams(),
  {showAmounts:false,fullActiveList:true});
 const actual=pasajeros.map(({id,nombre,apellido,control,motivos_control})=>({id,nombre,apellido,control,motivos_control}));
 const {rows:[latest]}=await client.query(`select id,revision,pasajeros,pendientes,observaciones,actor,creada_en
  from autorizaciones_lista_contingente where contingente_id=$1 order by revision desc limit 1`,[id]);
 const huella=listFingerprint(actual);
 return {salida,actual,huella,autorizacion:latest??null,
  vigente:latest&&salida.activo?listFingerprint(latest.pasajeros)===huella:null};
}

async function departureList(id) {
 return transaction(client=>prepareDepartureList(client,id),true);
}

async function departureListSnapshot(id,revision) {
 if(!/^[1-9]\d{0,9}$/.test(revision)||Number(revision)>2147483647) throw fail('Revisión de lista no válida.');
 return transaction(async client=>{
  const salida=await logisticsDeparture(client,id);
  const {rows:[autorizacion]}=await client.query(`select revision,pasajeros from autorizaciones_lista_contingente
    where contingente_id=$1 and revision=$2`,[id,Number(revision)]);
  if(!autorizacion) throw fail('No encontramos esa revisión autorizada.',404);
  return {salida,autorizacion};
 },true);
}

async function authorizeDepartureList(id,input,actor) {
 const requestId=nullableId(input?.id,'Identificador de autorización');
 const observations=typeof input?.observaciones==='string'?input.observaciones.trim():null;
 if(!UUID.test(id)||!requestId||input.confirmada!==true||!Number.isSafeInteger(input.revision)||input.revision<0||
   !/^[a-f0-9]{64}$/.test(input.huella||'')||observations===null||observations.length>2000) {
  throw fail('Confirmá la revisión de la lista antes de autorizarla.');
 }
 return transaction(async client=>{
  await logisticsDeparture(client,id,true);
  const {rows:[previous]}=await client.query('select * from autorizaciones_lista_contingente where id=$1',[requestId]);
  if(previous) {
   if(previous.contingente_id===id && previous.revision===input.revision+1 && previous.actor===actor &&
     previous.observaciones===observations && listFingerprint(previous.pasajeros)===input.huella) {
    return {creada:false,autorizacion:previous};
   }
   throw fail('El identificador ya corresponde a otra autorización.',409);
  }
  const {salida,actual,huella,autorizacion}=await prepareDepartureList(client,id);
  if(!salida.activo) throw fail('Solo se puede autorizar la lista de una salida activa.',409);
  if((autorizacion?.revision??0)!==input.revision||huella!==input.huella) {
   throw fail('La lista cambió. Volvé a consultarla antes de autorizarla.',409);
  }
  if(!actual.length) throw fail('Asigná pasajeros activos antes de autorizar la lista.',409);
  const pending=actual.filter(row=>row.control!=='sin_bloqueo_registrado').length;
  if(pending&&observations.length<3) throw fail('Escribí una observación sobre los pasajeros con pendientes.');
  const {rows:[saved]}=await client.query(`insert into autorizaciones_lista_contingente
    (id,contingente_id,revision,pasajeros,pendientes,observaciones,actor)
    values($1,$2,$3,$4::jsonb,$5,$6,$7) on conflict do nothing returning *`,
    [requestId,id,input.revision+1,JSON.stringify(actual),pending,observations,actor]);
  if(!saved) throw fail('La lista cambió. Volvé a consultarla antes de autorizarla.',409);
  await audit(client,'contingente',id,'autorizar_lista',actor,{revision:saved.revision,pasajeros:actual.length,pendientes:pending});
  return {creada:true,autorizacion:saved};
 });
}

async function closeDeparture(id,input,actor){
 if(!UUID.test(id)||input?.confirmado!==true)throw fail('Confirmá el cierre de la salida.');
 return transaction(async client=>{
  const departure=await logisticsDeparture(client,id,true);
  if(departure.cerrado_at)return {cerrado_at:departure.cerrado_at};
  if(!departure.activo || !departure.fecha_regreso || departure.fecha_regreso>=require('./student-delinquency').todayInCordoba())
   throw fail('La salida debe estar activa y haber pasado su fecha de regreso.',409);
  const {rows:[closed]}=await client.query(`update contingentes
    set activo=false,cerrado_at=now(),cerrado_por=$2 where id=$1 returning cerrado_at::text`,[id,actor]);
  await audit(client,'contingente',id,'cerrar_viaje',actor);
  return closed;
 });
}
async function logisticsDeparture(client,id,lock=false) {
 if (!UUID.test(id)) throw fail('Salida no válida.');
 const {rows:[departure]}=await client.query(`select c.id,c.nombre,c.fecha_salida::text,c.fecha_regreso::text,c.cerrado_at::text,
   (c.activo and v.estado<>'inactivo') as activo,v.titulo
   from contingentes c join viajes v on v.id=c.viaje_id and v.categoria in ('estudiantil','mixto')
   where c.id=$1`+(lock?' for update of c':''),[id]);
 if (!departure) throw fail('No encontramos esa salida.',404);
 return departure;
}

function outsideDepartureDates(activity,departure) {
 return (departure.fecha_salida && activity.fecha<departure.fecha_salida) ||
   (departure.fecha_regreso && activity.fecha>departure.fecha_regreso);
}

function outsideBookingDates(booking,departure) {
 return Boolean(booking&&(outsideDepartureDates({fecha:booking.ingreso},departure)||
   outsideDepartureDates({fecha:booking.egreso},departure)));
}

async function logistics(id) {
 return transaction(async client=>{
  const salida=await logisticsDeparture(client,id);
  const {rows:revisiones}=await client.query(`select revision,transporte,alojamiento,coordinacion,itinerario,vehiculos,habitaciones,coordinadores,reserva_alojamiento,actor,creada_en,
   proveedor_transporte_id,proveedor_alojamiento_id,proveedor_transporte_nombre,proveedor_alojamiento_nombre
   from logistica_contingentes where contingente_id=$1 order by revision desc limit 30`,[id]);
  const fueraDeFecha=(revisiones[0]?.itinerario||[]).filter(activity=>outsideDepartureDates(activity,salida)).length;
  const current=revisiones[0];
  const {rows:proveedores}=await client.query(`select id,nombre,servicio,estado from proveedores_turismo
    where estado='activo' or id=any($1::uuid[]) order by lower(nombre),id`,[
      [current?.proveedor_transporte_id,current?.proveedor_alojamiento_id].filter(Boolean)
    ]);
  const {rows:pasajeros}=await client.query(`select p.id,concat_ws(' ',per.apellido,per.nombre) as nombre
    from pasajeros p join personas per on per.id=p.persona_id
    where p.contingente_id=$1 and p.estado='activo' order by lower(per.apellido),lower(per.nombre),p.id`,[id]);
  return {salida,revisiones,fueraDeFecha,reservaFueraDeFecha:outsideBookingDates(current?.reserva_alojamiento,salida),
    proveedores,pasajeros,ocupacion:{activos:pasajeros.length}};
 },true);
}

function logisticsText(value,max) {
 if (typeof value!=='string' || value.trim().length>max) throw fail('Revisá el largo de los datos de logística.');
 return value.trim();
}

const logisticsProviders=['transporte','alojamiento'];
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
 let vehicles;
 if(input.vehiculos!==undefined){
  if(!Array.isArray(input.vehiculos)||input.vehiculos.length>50) throw fail('Registrá hasta 50 vehículos por salida.');
  const used=new Set();
  vehicles=input.vehiculos.map(item=>{
   const identificacion=logisticsText(item?.identificacion,80);
   const plazas=item?.plazas;
   const key=identificacion.toLowerCase();
   if(!key||used.has(key)||!Number.isInteger(plazas)||plazas<1||plazas>500) {
    throw fail('Cada vehículo necesita una identificación única y entre 1 y 500 plazas.');
   }
   used.add(key);
   return {identificacion,plazas};
  });
 }
 let rooms;
 if(input.habitaciones!==undefined){
  if(!Array.isArray(input.habitaciones)||input.habitaciones.length>100) throw fail('Registrá hasta 100 habitaciones por salida.');
  const roomNames=new Set(), assigned=new Set();
  rooms=input.habitaciones.map(item=>{
   const identificacion=logisticsText(item?.identificacion,80);
   const plazas=item?.plazas;
   const key=identificacion.toLowerCase();
   if(!key||roomNames.has(key)||!Number.isInteger(plazas)||plazas<1||plazas>500) {
    throw fail('Cada habitación necesita una identificación única y una cantidad válida de plazas.');
   }
   roomNames.add(key);
   if(!Array.isArray(item.pasajeros)||item.pasajeros.length>plazas) throw fail('La habitación supera sus plazas disponibles.');
   const pasajeros=item.pasajeros.map(id=>{
    if(typeof id!=='string'||!UUID.test(id)) throw fail('Elegí pasajeros válidos de la salida.');
    const normalized=id.toLowerCase();
    if(assigned.has(normalized)) throw fail('Cada pasajero puede ocupar una sola habitación.');
    assigned.add(normalized);
    return normalized;
   }).sort();
   return {identificacion,plazas,pasajeros};
  });
 }
 let coordinators;
 if(input.coordinadores!==undefined){
  if(!Array.isArray(input.coordinadores)||input.coordinadores.length>30) throw fail('Se admiten hasta 30 coordinadores.');
  const names=new Set();
  let responsible=false;
  coordinators=input.coordinadores.map(item=>{
   const nombre=logisticsText(item?.nombre,120);
   const rol=item?.rol;
   if(!nombre||!['responsable','acompanante'].includes(rol)) throw fail('Completá el nombre y el rol de cada coordinador.');
   const key=nombre.toLowerCase().replace(/\s+/g,' ');
   if(names.has(key)) throw fail('Cada coordinador puede figurar una sola vez.');
   if(rol==='responsable'&&responsible) throw fail('Elegí un solo responsable de coordinación.');
   names.add(key);
   responsible ||= rol==='responsable';
   return {nombre,rol};
  });
 }
 let booking;
 if(input.reserva_alojamiento!==undefined){
  booking=null;
  if(input.reserva_alojamiento!==null){
   const {referencia,ingreso,egreso}=input.reserva_alojamiento;
   if(!dated(ingreso)||!dated(egreso)||egreso<=ingreso) throw fail('Ingresá el ingreso y un egreso posterior para la reserva de alojamiento.');
   const code=logisticsText(referencia,120);
   if(!code) throw fail('Ingresá la referencia de la reserva de alojamiento.');
   booking={referencia:code,ingreso,egreso};
  }
 }
 const providers=Object.fromEntries(logisticsProviders.map(kind=>{
  const field='proveedor_'+kind+'_id';
  const value=input[field];
  if(value!=null&&value!==''&&(typeof value!=='string'||!UUID.test(value))) throw fail('Elegí un proveedor válido.');
  return [field,value===undefined?undefined:value?value.toLowerCase():null];
 }));
 return {...providers,coordinadores:coordinators,vehiculos:vehicles,habitaciones:rooms,reserva_alojamiento:booking,transporte:logisticsText(input.transporte,2000),alojamiento:logisticsText(input.alojamiento,2000),
  coordinacion:logisticsText(input.coordinacion,2000),itinerario:itinerary};
}

async function saveLogistics(id,input,actor) {
 const data=normalizeLogistics(input);
 return transaction(async client=>{
  const ids=data.habitaciones?.flatMap(room=>room.pasajeros)??[];
  // Bloquear pasajeros antes que el contingente, igual que al cambiar de salida.
  const {rows:occupants}=ids.length?(await client.query(`select p.id,p.contingente_id,p.estado,
    concat_ws(' ',per.apellido,per.nombre) as nombre from pasajeros p join personas per on per.id=p.persona_id
    where p.id=any($1::uuid[]) order by p.id for share of p`,[ids])):{rows:[]};
  const departure=await logisticsDeparture(client,id,true);
  const {rows:[prior]}=await client.query('select * from logistica_contingentes where id=$1',[input.id]);
  if (prior) {
   const sameItinerary=prior.itinerario.length===data.itinerario.length && prior.itinerario.every((item,i)=>
    ['fecha','hora','actividad'].every(key=>item[key]===data.itinerario[i][key]));
   const sameVehicles=data.vehiculos===undefined || (prior.vehiculos.length===data.vehiculos.length &&
     prior.vehiculos.every((item,index)=>item.identificacion===data.vehiculos[index].identificacion && item.plazas===data.vehiculos[index].plazas));
   const sameRooms=data.habitaciones===undefined || (prior.habitaciones.length===data.habitaciones.length &&
     prior.habitaciones.every((item,index)=>{
       const next=data.habitaciones[index];
       return item.identificacion===next.identificacion && item.plazas===next.plazas &&
         item.pasajeros.length===next.pasajeros.length && item.pasajeros.every((person,i)=>person.id===next.pasajeros[i]);
     }));
   const sameCoordinators=data.coordinadores===undefined||(prior.coordinadores.length===data.coordinadores.length&&
     prior.coordinadores.every((item,i)=>item.nombre===data.coordinadores[i].nombre&&item.rol===data.coordinadores[i].rol));
   const sameBooking=data.reserva_alojamiento===undefined||prior.reserva_alojamiento===data.reserva_alojamiento||
     (prior.reserva_alojamiento&&data.reserva_alojamiento&&['ingreso','egreso','referencia']
       .every(key=>prior.reserva_alojamiento[key]===data.reserva_alojamiento[key]));
   if (prior.contingente_id===id && prior.revision===input.revision+1 && prior.actor===actor &&
     prior.transporte===data.transporte && prior.alojamiento===data.alojamiento &&
     prior.coordinacion===data.coordinacion && sameItinerary && sameVehicles && sameRooms && sameCoordinators && sameBooking && logisticsProviders.every(kind=>{
       const key='proveedor_'+kind+'_id';
       return data[key]===undefined||data[key]===prior[key];
     })) return {revision:prior.revision,creada:false};
   throw fail('El identificador ya corresponde a otra revisión de logística.',409);
  }
  if (departure.cerrado_at) throw fail('La salida está cerrada y conserva su ficha logística.',409);
  if (data.itinerario.some(row=>outsideDepartureDates(row,departure))) throw fail('El itinerario debe quedar dentro de las fechas de la salida.');
  const {rows:[latest]}=await client.query(`select revision,proveedor_transporte_id,proveedor_alojamiento_id,vehiculos,habitaciones,coordinadores,reserva_alojamiento from logistica_contingentes
    where contingente_id=$1 order by revision desc limit 1`,[id]);
  if ((latest?.revision||0)!==input.revision) throw fail('La ficha logística cambió. Volvé a consultarla antes de guardar.',409);
  const providerIds=logisticsProviders.map(kind=>{
    const key='proveedor_'+kind+'_id';
    return data[key]===undefined ? latest?.[key]??null : data[key];
  });
  const {rows:providers}=await client.query('select id,nombre,estado from proveedores_turismo where id=any($1::uuid[]) order by id for share',[providerIds.filter(Boolean)]);
  const providerNames=providerIds.map((providerId,index)=>{
    if(!providerId)return null;
    const provider=providers.find(row=>row.id===providerId);
    if(!provider || (provider.estado!=='activo' && providerId!==latest?.['proveedor_'+logisticsProviders[index]+'_id'])) {
      throw fail('Elegí un proveedor activo para la salida.',409);
    }
    return provider.nombre;
  });
  if(occupants.length!==ids.length||occupants.some(row=>row.estado!=='activo'||row.contingente_id!==id)) {
    throw fail('Las habitaciones solo pueden incluir pasajeros activos de esta salida.',409);
  }
  const names=new Map(occupants.map(row=>[row.id,row.nombre]));
  const rooms=data.habitaciones?.map(room=>({...room,pasajeros:room.pasajeros.map(id=>({id,nombre:names.get(id)}))}))
    ??latest?.habitaciones??[];
  const booking=data.reserva_alojamiento===undefined ? latest?.reserva_alojamiento??null : data.reserva_alojamiento;
  if(outsideBookingDates(booking,departure)) throw fail('La reserva de alojamiento debe quedar dentro de las fechas de la salida.');
  const revision=input.revision+1;
  const inserted=(await client.query(`insert into logistica_contingentes
    (id,contingente_id,revision,transporte,alojamiento,coordinacion,itinerario,actor,
      proveedor_transporte_id,proveedor_alojamiento_id,proveedor_transporte_nombre,proveedor_alojamiento_nombre,vehiculos,habitaciones,coordinadores,reserva_alojamiento)
    values($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb) on conflict do nothing returning id`,
    [input.id,id,revision,data.transporte,data.alojamiento,data.coordinacion,JSON.stringify(data.itinerario),actor,...providerIds,...providerNames,JSON.stringify(data.vehiculos??latest?.vehiculos??[]),JSON.stringify(rooms),JSON.stringify(data.coordinadores??latest?.coordinadores??[]),booking?JSON.stringify(booking):null])).rows[0];
  if (!inserted) throw fail('El identificador ya corresponde a otra revisión de logística.',409);
  await audit(client,'contingente',id,'actualizar_logistica',actor,{revision});
  return {revision,creada:true};
 });
}

module.exports={metadata,save,linkGroup,assignPassenger,departureControl,departureDirectory,departureList,departureListSnapshot,authorizeDepartureList,closeDeparture,logistics,saveLogistics};
