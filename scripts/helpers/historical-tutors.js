// Solo solicitudes PENDIENTES en una transacción de la copia local del integrador.
// La aceptación declarada no verifica identidad, no crea vínculos ni da acceso.
// Replay coteja el estado PENDIENTE inicial; tras revisión humana legítima
// rechaza sin revertir la solicitud ni sus vínculos, que siguen operando normalmente.
const {createHash,randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {validarFichaTutor}=require('../../assets/js/modules/ficha-validation');
const {createHistoricalDiagnostics}=require('./historical-diagnostics');
const ACTOR='importacion_tutores_historicos_local';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const failure=()=>Object.assign(new Error('La solicitud histórica de tutor o sus referencias requieren revisión.'),
  {code:'EAA_HISTORICAL_TUTORS',statusCode:409});
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const id=(lote,key)=>{const s=hash([ACTOR,lote,key]);return `${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;};
const tutorFields=['nombre','apellido','tipoDocumento','numeroDocumento','cuilCuit','celular','email','parentesco','aceptaCondiciones'];
function form(row) {return {pasajeroNombre:row.pasajero.nombre,pasajeroApellido:row.pasajero.apellido,
  pasajeroNumeroDocumento:row.pasajero.dni,...row.tutor};}
function validateHistoricalTutors(source) {
  const diagnostic=createHistoricalDiagnostics('TUTORES');
  return diagnostic.at({celda:'estructura'},()=>{
    if(!exact(source,['formato','procedencia','solicitudes'])||source.formato!==1||
      !exact(source.procedencia,['fuente','referencia'])||!text(source.procedencia.fuente,200)||!text(source.procedencia.referencia,1000)||
      !Array.isArray(source.solicitudes)||source.solicitudes.length<1||source.solicitudes.length>500)throw failure();
    const keys=new Set(),targets=new Set();
    for(const [index,row] of source.solicitudes.entries())diagnostic.at({fila:index+1,celda:'estructura'},()=>{
      const check=(condition,celda,motivo='validacion')=>{if(!condition)throw diagnostic.annotate(failure(),{fila:index+1,celda,motivo});};
      check(exact(row,['clave','pasajero','tutor','registradoEn','operadorOriginal']),'estructura');
      check(text(row.clave,100)&&!keys.has(row.clave),'clave');keys.add(row.clave);
      check(text(row.operadorOriginal,120),'operadorOriginal');
      check(typeof row.registradoEn==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.registradoEn)&&
        !row.registradoEn.startsWith('0000')&&Number.isFinite(Date.parse(row.registradoEn))&&
        new Date(row.registradoEn).toISOString()===row.registradoEn,'registradoEn');
      check(exact(row.pasajero,['contratoCodigo','dni','grupoId','viajeId','nombre','apellido']),'pasajero');
      const p=row.pasajero;
      check(text(p.contratoCodigo,100),'pasajero.contratoCodigo');check(typeof p.dni==='string'&&/^\d{7,8}$/.test(p.dni),'pasajero.dni');
      check(uuid(p.grupoId),'pasajero.grupoId');check(uuid(p.viajeId),'pasajero.viajeId');
      check(text(p.nombre,80),'pasajero.nombre');check(text(p.apellido,80),'pasajero.apellido');
      check(exact(row.tutor,tutorFields),'tutor');
      for(const field of tutorFields.filter(field=>field!=='aceptaCondiciones'))check(text(row.tutor[field],field==='email'?254:200),'tutor.'+field);
      check(row.tutor.aceptaCondiciones===true,'tutor.aceptaCondiciones');
      const input=form(row),validation=validarFichaTutor(input,{hoy:new Date(row.registradoEn)});
      if(!validation.ok) {
        // El nombre de campo proviene exclusivamente del esquema normal.
        const field=Object.keys(input).find(field=>Object.hasOwn(validation.errores,field));
        check(false,field?.startsWith('pasajero')?'pasajero':tutorFields.includes(field)?'tutor.'+field:'estructura');
      }
      for(const field of Object.keys(input))check(validation.datos[field]===input[field],
        field.startsWith('pasajero')?'pasajero':tutorFields.includes(field)?'tutor.'+field:'estructura');
      const key=JSON.stringify([p.contratoCodigo,p.dni,row.tutor.numeroDocumento]);
      check(!targets.has(key),'tutor.numeroDocumento','conflicto');targets.add(key);
    });
    return {solicitudes:source.solicitudes.length};
  });
}
async function target(client,row,{replay=false}={}) {
  const p=row.pasajero;
  const {rows}=await client.query(`select p.id,p.persona_id,p.contrato_id,p.grupo_id,p.viaje_id,pe.tipo_documento,
    pe.numero_documento,pe.nombre,pe.apellido,c.codigo_contrato,g.viaje_id as grupo_viaje,
    c.grupo_id as contrato_grupo,c.viaje_id as contrato_viaje
    from pasajeros p join personas pe on pe.id=p.persona_id join contratos c on c.id=p.contrato_id
    join grupos g on g.id=p.grupo_id join viajes v on v.id=p.viaje_id
    where pe.tipo_documento='DNI' and pe.numero_documento=$1 and c.codigo_contrato=$2
      and v.categoria in ('estudiantil','mixto') for share of p,pe,c,g,v`,[p.dni,p.contratoCodigo]);
  const current=rows[0];
  if(rows.length!==1||current.grupo_id!==p.grupoId.toLowerCase()||current.viaje_id!==p.viajeId.toLowerCase()||
    current.contrato_grupo!==current.grupo_id||current.contrato_viaje!==current.viaje_id||current.grupo_viaje!==current.viaje_id||
    !replay&&(current.nombre!==p.nombre||current.apellido!==p.apellido))throw failure();
  delete current.nombre;delete current.apellido;return current;
}
async function snapshot(client,source,lote) {
  const result=[];
  for(const row of source.solicitudes) {
    const passenger=await target(client,row,{replay:true});
    const {rows:[stored]}=await client.query(`select to_jsonb(f) as ficha,
      round(extract(epoch from f.created_at)*1000000)::text as creada_micros,
      round(extract(epoch from f.updated_at)*1000000)::text as actualizada_micros,
      (select coalesce(jsonb_agg(to_jsonb(pr) order by pr.responsable_id),'[]'::jsonb)
        from pasajero_responsables pr where pr.ficha_tutor_id=f.id) as vinculos
      from fichas_tutor f where f.id=$1`,[id(lote,row.clave)]);
    if(!stored)throw failure();
    // La migración tipada no reescribe snapshots V1 ni su fuente/huella.
    // En una base anterior la columna no existía; tras migrar debe ser DNI.
    if(Object.hasOwn(stored.ficha,'pasajero_tipo_documento')) {
      if(stored.ficha.pasajero_tipo_documento!=='DNI')throw failure();
      delete stored.ficha.pasajero_tipo_documento;
    }
    const f=form(row),{created_at,updated_at,...fields}=stored.ficha;
    const expected={id:id(lote,row.clave),pasajero_nombre:f.pasajeroNombre,pasajero_apellido:f.pasajeroApellido,
      pasajero_numero_documento:f.pasajeroNumeroDocumento,nombre:f.nombre,apellido:f.apellido,tipo_documento:f.tipoDocumento,
      numero_documento:f.numeroDocumento,cuil_cuit:f.cuilCuit,celular:f.celular,email:f.email,parentesco:f.parentesco,
      acepta_condiciones:true,estado_revision:'pendiente',observaciones:null,pasajero_id:passenger.id,
      vinculo_verificado_por:null,vinculo_verificado_at:null};
    const micros=String(BigInt(Date.parse(row.registradoEn))*1000n);
    if(!isDeepStrictEqual(fields,expected)||stored.creada_micros!==micros||stored.actualizada_micros!==micros||
      !isDeepStrictEqual(stored.vinculos,[]))throw failure();
    result.push({pasajero:passenger,...stored});
  }
  return result;
}
async function applyHistoricalTutors(client,source,{lote}={}) {
  const diagnostic=createHistoricalDiagnostics('TUTORES');let position={celda:'estructura'};
  if(!client||typeof client.query!=='function'||typeof lote!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(lote))throw diagnostic.annotate(failure(),position);
  validateHistoricalTutors(source);source=structuredClone(source);
  const huella=hash(source),point='tutores_historicos_'+randomUUID().replaceAll('-','');let opened=false;
  try {
    await client.query('SAVEPOINT '+point);opened=true;
    await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':lote:'+lote]);
    const locks=new Set(source.solicitudes.map(row=>JSON.stringify([row.pasajero.dni,row.tutor.numeroDocumento])));
    for(const key of [...locks].sort())await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':solicitud:'+key]);
    // La revisión normal bloquea ficha_tutor antes del pasajero. Mantener orden.
    await client.query('select id from fichas_tutor where id=any($1::uuid[]) order by id for update',[source.solicitudes.map(row=>id(lote,row.clave)).sort()]);
    const {rows:prior}=await client.query(`select actor_username,detalle from eventos_administrativos
      where entidad=$1 and entidad_id=$2 and accion='aplicar' order by id`,[ACTOR,id(lote,'lote')]);
    const resumen={solicitudes_creadas:source.solicitudes.length,pendientes:source.solicitudes.length,
      identidades_verificadas:0,vinculos_creados:0,accesos_creados:0};
    if(prior.length) {
      position={celda:'replay',motivo:'replay'};
      const stored=prior[0].detalle;
      if(prior.length!==1||prior[0].actor_username!==ACTOR||!exact(stored,['lote','huella','fuente','snapshot','resumen'])||
        stored.lote!==lote||stored.huella!==huella||!isDeepStrictEqual(stored.fuente,source)||!isDeepStrictEqual(stored.resumen,resumen)||
        !isDeepStrictEqual(await snapshot(client,source,lote),stored.snapshot))throw failure();
      await client.query('RELEASE SAVEPOINT '+point);opened=false;return {...resumen,reaplicado:true};
    }
    for(const [index,row] of source.solicitudes.entries()) {
      position={fila:index+1,celda:'pasajero',motivo:'referencias'};const p=await target(client,row);
      position={fila:index+1,celda:'tutor.numeroDocumento',motivo:'conflicto'};
      const {rows:existing}=await client.query(`select id from fichas_tutor
        where pasajero_numero_documento=$1 and numero_documento=$2 and estado_revision<>'rechazada'
        and (pasajero_id=$3 or pasajero_id is null) for update`,[row.pasajero.dni,row.tutor.numeroDocumento,p.id]);
      if(existing.length)throw failure();
      position={fila:index+1,celda:'tutor',motivo:'copia'};
      const f=form(row);
      await client.query(`insert into fichas_tutor(id,pasajero_nombre,pasajero_apellido,pasajero_numero_documento,
        nombre,apellido,tipo_documento,numero_documento,cuil_cuit,celular,email,parentesco,acepta_condiciones,
        estado_revision,pasajero_id,vinculo_verificado_por,vinculo_verificado_at,created_at,updated_at)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,'pendiente',$13,null,null,$14,$14)`,
        [id(lote,row.clave),f.pasajeroNombre,f.pasajeroApellido,f.pasajeroNumeroDocumento,f.nombre,f.apellido,
          f.tipoDocumento,f.numeroDocumento,f.cuilCuit,f.celular,f.email,f.parentesco,p.id,row.registradoEn]);
    }
    position={celda:'registro',motivo:'copia'};
    const stored={lote,huella,fuente:source,snapshot:await snapshot(client,source,lote),resumen};
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values($1,$2,'aplicar',$1,$3::jsonb)`,[ACTOR,id(lote,'lote'),JSON.stringify(stored)]);
    await client.query('RELEASE SAVEPOINT '+point);opened=false;return {...resumen,reaplicado:false};
  }catch(error) {
    if(opened){try{await client.query('ROLLBACK TO SAVEPOINT '+point);await client.query('RELEASE SAVEPOINT '+point);}catch{throw diagnostic.annotate(failure(),{celda:'registro',motivo:'copia'});}}
    if(error.code==='EAA_HISTORICAL_TUTORS')throw diagnostic.annotate(error,position);
    throw diagnostic.copy(failure(),error,position);
  }
}
module.exports={validateHistoricalTutors,applyHistoricalTutors};
