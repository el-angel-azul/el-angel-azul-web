// Alta contractual explícita en la transacción de una copia local del integrador.
// No abre conexiones, no asigna correlativos y no registra una firma documental.
const {createHash,randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {schedule}=require('../../lib/student-accounts');
const {normalizeSubscribers}=require('../../lib/group-contract');
const {createHistoricalDiagnostics}=require('./historical-diagnostics');
const ACTOR='importacion_contrato_historico_local';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=(message='La fuente contractual requiere revisión antes de aplicarse.')=>
  Object.assign(new Error(message),{code:'EAA_HISTORICAL_CONTRACT',statusCode:409});
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const stableId=(lote,type,key='')=>{const s=hash([ACTOR,lote,type,key]);return `${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;};
function exact(value,fields,optional=[]) {
  if(!value||typeof value!=='object'||Array.isArray(value)||fields.some(field=>!Object.hasOwn(value,field))||
    Object.keys(value).some(field=>!fields.includes(field)&&!optional.includes(field)))throw fail();
}
function text(value,min,max,lines=false) {
  if(typeof value!=='string'||value.length<min||value.length>max||value!==value.trim()||
    (lines?/\u0000/:/[\u0000-\u001f\u007f]/).test(value))throw fail();
}
const date=value=>typeof value==='string'&&!value.startsWith('0000')&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const id=value=>typeof value==='string'&&UUID.test(value);
const money=value=>typeof value==='string'&&/^\d{1,9}(?:\.\d{1,2})?$/.test(value);
function validateHistoricalContract(source) {
  const diagnostic=createHistoricalDiagnostics('CONTRATO');
  const at=(hoja,celda,operation,fila)=>diagnostic.at({hoja,celda,motivo:'validacion',...(fila===undefined?{}:{fila})},operation);
  const check=(condition,celda)=>at('CONTRATO',celda,()=>{if(!condition)throw fail();},1);
  return at('CONTRATO','estructura',()=>{
    exact(source,['codigo','fecha_creacion','estado','grupo_id','viaje_id','producto_id','fecha_salida','fecha_regreso',
      'revision_suscriptores','suscriptores','fecha_limite_pago','inscripcion_abierta','planes','procedencia','servicios','condiciones']);
    at('CONTRATO','codigo',()=>text(source.codigo,1,100),1);
    check(source.estado==='activo','estado');check(source.inscripcion_abierta===false,'inscripcion_abierta');
    for(const field of ['fecha_creacion','fecha_salida','fecha_regreso'])check(date(source[field]),field);
    check(source.fecha_regreso>=source.fecha_salida,'fecha_regreso');
    for(const field of ['grupo_id','viaje_id','producto_id'])check(id(source[field]),field);
    check(source.producto_id.toLowerCase()===source.viaje_id.toLowerCase(),'producto_id');
    check(Number.isInteger(source.revision_suscriptores)&&source.revision_suscriptores>=1&&source.revision_suscriptores<=2147483647,'revision_suscriptores');
    check(source.fecha_limite_pago===null||date(source.fecha_limite_pago),'fecha_limite_pago');
    check(!source.fecha_limite_pago||source.fecha_limite_pago<=source.fecha_salida,'fecha_limite_pago');
    check(Array.isArray(source.suscriptores)&&source.suscriptores.length===2,'suscriptores');
    for(const [index,subscriber] of source.suscriptores.entries()) {
      at('SUSCRIPTORES','estructura',()=>exact(subscriber,['nombre','dni','telefono','email']),index+1);
      for(const field of ['nombre','dni','telefono','email'])at('SUSCRIPTORES',field,()=>text(subscriber[field],0,field==='email'?160:120),index+1);
      at('SUSCRIPTORES','dni',()=>{if(typeof subscriber.dni!=='string'||!/^\d{7,8}$/.test(subscriber.dni))throw fail();},index+1);
    }
    const {subscribers,deadline}=at('CONTRATO','suscriptores',()=>normalizeSubscribers({revision:source.revision_suscriptores,
      suscriptores:source.suscriptores,fecha_limite_pago:source.fecha_limite_pago}),1);
    at('CONTRATO','procedencia',()=>exact(source.procedencia,['fuente','referencia']),1);
    at('CONTRATO','procedencia.fuente',()=>text(source.procedencia.fuente,2,200),1);
    at('CONTRATO','procedencia.referencia',()=>text(source.procedencia.referencia,2,1000),1);
    for(const field of ['servicios','condiciones'])at('CONTRATO',field,()=>text(source[field],3,6000,true),1);
    check(Array.isArray(source.planes)&&source.planes.length>=1&&source.planes.length<=20&&source.planes.some(plan=>plan?.activo===true),'planes');
    const keys=new Set();
    const plans=source.planes.map((plan,index)=>at('PLANES','estructura',()=>{
      const field=(celda,operation)=>at('PLANES',celda,operation,index+1);
      const required=(condition,celda)=>field(celda,()=>{if(!condition)throw fail();});
      exact(plan,['clave','nombre','version','activo','moneda','total','condiciones','cuotas']);
      field('clave',()=>text(plan.clave,1,100));field('nombre',()=>text(plan.nombre,2,180));field('condiciones',()=>text(plan.condiciones,0,10000,true));
      required(!keys.has(plan.clave),'clave');required(typeof plan.activo==='boolean','activo');required(plan.moneda==='ARS','moneda');required(money(plan.total),'total');
      required(Number.isInteger(plan.version)&&plan.version>=1&&plan.version<=2147483647,'version');
      required(Array.isArray(plan.cuotas)&&plan.cuotas.length>=1&&plan.cuotas.length<=24,'cuotas');keys.add(plan.clave);
      for(const [quotaIndex,quota] of plan.cuotas.entries()) {
        const prefix='cuotas['+quotaIndex+']';
        field(prefix,()=>exact(quota,['numero','concepto','monto','vencimiento'],['segundoVencimiento','recargoSegundo']));
        required(quota.numero===quotaIndex+1,prefix+'.numero');required(money(quota.monto),prefix+'.monto');required(date(quota.vencimiento),prefix+'.vencimiento');
        required(Object.hasOwn(quota,'segundoVencimiento')===Object.hasOwn(quota,'recargoSegundo'),prefix+'.segundoVencimiento');
        if(Object.hasOwn(quota,'segundoVencimiento')){required(date(quota.segundoVencimiento),prefix+'.segundoVencimiento');required(money(quota.recargoSegundo),prefix+'.recargoSegundo');}
        field(prefix+'.concepto',()=>text(quota.concepto,1,200));
      }
      return {...plan,data:field('cuotas',()=>schedule(plan,plan.cuotas.length))};
    },index+1));
    return {subscribers,deadline,plans};
  },1);
}
async function target(client,source,{replay=false}={}) {
  const {rows}=await client.query(`select g.id,g.viaje_id,g.estado as grupo_estado,v.estado as viaje_estado,co.activo,
    v.categoria,v.fecha_salida::text,v.fecha_regreso::text from grupos g join viajes v on v.id=g.viaje_id
    join colegios co on co.id=g.colegio_id where g.id=$1 and v.id=$2
    for share of g,v,co`,[source.grupo_id,source.viaje_id]);
  if(rows.length!==1||(!replay&&(rows[0].grupo_estado!=='activo'||rows[0].viaje_estado==='inactivo'||!rows[0].activo||
    !['estudiantil','mixto'].includes(rows[0].categoria)||rows[0].fecha_salida!==source.fecha_salida||rows[0].fecha_regreso!==source.fecha_regreso))) {
    throw fail('El grupo, producto y fechas no coinciden con las referencias existentes de la copia.');
  }
}
async function contractSnapshot(client,contractId,lote) {
  const {rows:[row]}=await client.query(`select jsonb_build_object(
    'contrato',(select jsonb_build_object('id',id,'codigo',codigo_contrato,'viaje',viaje_id,'grupo',grupo_id,'estado',estado,
      'fecha',fecha_creacion::text,'abierta',inscripcion_abierta) from contratos where id=$1),
    'suscriptores',(select jsonb_build_object('revision',revision,'suscriptores',suscriptores,'fecha',fecha_limite_pago::text)
      from datos_contrato_grupal where contrato_id=$1),
    'planes',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'contrato',p.contrato_id,'nombre',p.nombre,'cuotas',p.cuotas,'activo',p.activo,
      'version',cp.version,'moneda',cp.moneda,'total',cp.total_centavos::text,'cronograma',cp.cronograma,'condiciones',cp.condiciones)
      order by p.id),'[]'::jsonb) from planes_pago p left join condiciones_planes cp on cp.plan_id=p.id where p.contrato_id=$1),
    'eventos_planes',(select coalesce(jsonb_agg(jsonb_build_object('plan',e.entidad_id,'actor',e.actor_username,'accion',e.accion,'detalle',e.detalle,
      'id',e.id::text,'fecha_epoch',extract(epoch from e.created_at)::text)
      order by e.entidad_id,e.id),'[]'::jsonb) from eventos_administrativos e join planes_pago p on p.id=e.entidad_id
      where p.contrato_id=$1 and e.entidad='condiciones_plan' and e.accion='configurar' and e.actor_username=$3 and e.detalle->>'lote'=$2)
    ) as datos`,[contractId,lote,ACTOR]);
  return row.datos;
}
function sourceSnapshot(snapshot) {
  return {...snapshot,eventos_planes:snapshot.eventos_planes.map(({id,fecha_epoch,...event})=>event)};
}
function expectedSnapshot(source,data,lote) {
  const contractId=stableId(lote,'contrato');
  const plans=data.plans.map(plan=>({id:stableId(lote,'plan',plan.clave),contrato:contractId,nombre:plan.nombre,
    cuotas:plan.cuotas.length,activo:plan.activo,version:plan.version,moneda:plan.moneda,total:String(plan.data.total),
    cronograma:plan.data.rows,condiciones:plan.data.conditions})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  return {contrato:{id:contractId,codigo:source.codigo,viaje:source.viaje_id.toLowerCase(),grupo:source.grupo_id.toLowerCase(),
    estado:source.estado,fecha:source.fecha_creacion,abierta:false},
    suscriptores:{revision:source.revision_suscriptores,suscriptores:data.subscribers,fecha:data.deadline},
    planes:plans,eventos_planes:plans.map(plan=>({plan:plan.id,actor:ACTOR,accion:'configurar',detalle:{origen:ACTOR,lote,
      version:plan.version,total_centavos:plan.total,cronograma:plan.cronograma,condiciones:plan.condiciones}}))};
}
async function applyHistoricalContract(client,source,{lote,huella}={}) {
  const diagnostic=createHistoricalDiagnostics('CONTRATO');
  if(!client||typeof client.query!=='function'||typeof lote!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(lote))throw diagnostic.annotate(fail(),{celda:'lote',motivo:'validacion'});
  const point='contrato_historico_'+randomUUID().replaceAll('-','');let opened=false;
  try {
    await client.query('SAVEPOINT '+point);opened=true;
    await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':lote:'+lote]);
    const data=validateHistoricalContract(source);
    if(typeof huella!=='string'||!/^[a-f0-9]{64}$/.test(huella)||hash(source)!==huella)throw diagnostic.annotate(fail(),{celda:'lote',motivo:'conflicto'});
    await client.query('select pg_advisory_xact_lock(hashtext($1))',[ACTOR+':codigo:'+source.codigo]);
    const batchId=stableId(lote,'lote'),contractId=stableId(lote,'contrato');
    const resumen={contratos:1,planes:data.plans.length,suscriptores:2,firma_pendiente:true,fuente_documental_cotejada:false};
    const pendiente={estado:'sin_pdf_verificado',servicios:source.servicios,condiciones:source.condiciones,procedencia:source.procedencia};
    const expected=expectedSnapshot(source,data,lote);
    const {rows:prior}=await client.query("select detalle,actor_username from eventos_administrativos where entidad=$1 and entidad_id=$2 and accion='aplicar' order by id",[ACTOR,batchId]);
    if(prior.length) {
      const stored=prior[0].detalle;
      if(prior.length!==1||prior[0].actor_username!==ACTOR||stored.lote!==lote||stored.huella!==huella||!isDeepStrictEqual(stored.fuente,source)||
        !isDeepStrictEqual(stored.pendiente,pendiente)||!isDeepStrictEqual(stored.resumen,resumen)||
        !isDeepStrictEqual(sourceSnapshot(stored.snapshot),expected)||Object.keys(stored).length!==6)throw diagnostic.annotate(fail('El lote corresponde a otra fuente contractual.'),{celda:'replay',motivo:'replay'});
      await diagnostic.at({celda:'replay',motivo:'replay'},()=>target(client,source,{replay:true}));
      const current=await contractSnapshot(client,contractId,lote);
      if(!isDeepStrictEqual(current,stored.snapshot)||!isDeepStrictEqual(sourceSnapshot(current),expected))throw diagnostic.annotate(fail('El contrato o sus condiciones difieren del lote importado.'),{celda:'replay',motivo:'replay'});
      const {rows:[signed]}=await client.query('select exists(select 1 from condiciones_contratos_firmados where contrato_id=$1) as existe',[contractId]);
      await client.query('RELEASE SAVEPOINT '+point);opened=false;
      return {...prior[0].detalle.resumen,firma_pendiente:!signed.existe,reaplicado:true};
    }
    await diagnostic.at({celda:'referencias',motivo:'referencias'},()=>target(client,source));
    if((await client.query('select id from contratos where codigo_contrato=$1 or id=$2',[source.codigo,contractId])).rows.length)throw diagnostic.annotate(fail('El código contractual ya está registrado en la copia.'),{celda:'codigo',motivo:'conflicto'});
    await client.query(`insert into contratos(id,codigo_contrato,viaje_id,grupo_id,estado,fecha_creacion,inscripcion_abierta)
      values($1,$2,$3,$4,$5,$6,false)`,[contractId,source.codigo,source.viaje_id,source.grupo_id,source.estado,source.fecha_creacion]);
    await diagnostic.at({hoja:'SUSCRIPTORES',celda:'registro',motivo:'copia'},()=>client.query(`insert into datos_contrato_grupal(contrato_id,revision,suscriptores,fecha_limite_pago)
      values($1,$2,$3::jsonb,$4)`,[contractId,source.revision_suscriptores,JSON.stringify(data.subscribers),data.deadline]));
    for(const [planIndex,plan] of data.plans.entries()) {
      await diagnostic.at({hoja:'PLANES',fila:planIndex+1,celda:'registro',motivo:'copia'},async()=>{
      const planId=stableId(lote,'plan',plan.clave);
      await client.query(`insert into planes_pago(id,contrato_id,nombre,cuotas,activo) values($1,$2,$3,$4,$5)`,
        [planId,contractId,plan.nombre,plan.cuotas.length,plan.activo]);
      await diagnostic.at({hoja:'PLANES',fila:planIndex+1,celda:'cuotas',motivo:'copia'},()=>client.query(`insert into condiciones_planes(plan_id,version,moneda,total_centavos,cronograma,condiciones,actor_username)
        values($1,$2,'ARS',$3,$4::jsonb,$5,$6)`,[planId,plan.version,String(plan.data.total),JSON.stringify(plan.data.rows),plan.data.conditions,ACTOR]));
      await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
        values('condiciones_plan',$1,'configurar',$2,$3::jsonb)`,[planId,ACTOR,JSON.stringify({origen:ACTOR,lote,version:plan.version,
        total_centavos:String(plan.data.total),cronograma:plan.data.rows,condiciones:plan.data.conditions})]);
      });
    }
    const snapshot=await contractSnapshot(client,contractId,lote);
    if(!isDeepStrictEqual(sourceSnapshot(snapshot),expected))throw diagnostic.annotate(fail('El contrato o sus condiciones difieren de la fuente.'),{celda:'registro',motivo:'conflicto'});
    await client.query(`insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle)
      values($1,$2,'aplicar',$1,$3::jsonb)`,[ACTOR,batchId,JSON.stringify({lote,huella,fuente:source,
      pendiente,snapshot,resumen})]);
    await client.query('RELEASE SAVEPOINT '+point);opened=false;
    return {...resumen,reaplicado:false};
  } catch(error) {
    if(opened) {await client.query('ROLLBACK TO SAVEPOINT '+point).catch(()=>{});await client.query('RELEASE SAVEPOINT '+point).catch(()=>{});}
    if(error.code==='EAA_HISTORICAL_CONTRACT')throw diagnostic.annotate(error,{celda:'estructura',motivo:'validacion'});
    throw diagnostic.copy(fail(),error,{celda:'registro',motivo:'copia'});
  }
}
module.exports={applyHistoricalContract,validateHistoricalContract};
