require('./helpers/sin-secretos');
const {adulterar}=require('./helpers/adulterar');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-caja-contaminacion-ficticia'});
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
const {applyHistoricalRevisions:apply}=require('./helpers/historical-revisions');
const {prepareHistoricalCashContext:prepare}=require('./helpers/historical-cash-context');
const ACTOR='importacion_caja_historica_local',BATCH='paquete-subset-ficticio';
const poolFor=()=>process.env.EAA_TEST_POSTGRES_LOCAL==='1'?require('./helpers/postgres-local').crearPostgresLocal():require('./helpers/pglite-pool').crearPoolLocal();
const movementId=key=>{const s=createHash('sha256').update(JSON.stringify([ACTOR,BATCH,'movimiento',key])).digest('hex');return `${s.slice(0,8)}-${s.slice(8,12)}-5${s.slice(13,16)}-a${s.slice(17,20)}-${s.slice(20,32)}`;};
async function transact(pool,operation){const c=await pool.connect();try{await c.query('begin');const result=await operation(c);await c.query('commit');return result;}catch(e){await c.query('rollback');throw e;}finally{c.release();}}
async function fixture(pool){
 const {passengerId}=await require('./helpers/local-import-fixture').seedLocalImportTarget(pool);
 const {rows:[p]}=await pool.query('select persona_id,grupo_id,viaje_id,contrato_id,plan_pago_id from pasajeros where id=$1',[passengerId]);
 const addPassenger=async document=>{
  const {rows:[person]}=await pool.query("insert into personas(nombre,numero_documento) values('Persona ficticia del subset',$1) returning id",[document]);
  return (await pool.query(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
    values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,p.viaje_id,p.grupo_id,p.contrato_id,p.plan_pago_id])).rows[0].id;
 };
 const second=await addPassenger('00990081'),outsider=await addPassenger('00990082');
 const provenance={fuente:'Turno ficticio completo para subset',referencia:'Referencia documental ficticia'};
 const histories=['alpha','beta'].map((key,index)=>({clave:key,fuente:{formato:1,
  pasajero:{contratoCodigo:'70027',dni:index?'00990081':'00990070',grupoId:p.grupo_id,viajeId:p.viaje_id,planAsignadoId:p.plan_pago_id},
  procedencia:{...provenance},revisiones:[{clave:'plan-'+key,numero:1,creadaEn:'2024-01-01T09:00:00.000Z',
   plan:{nombre:'Plan ficticio explícito',version:1,moneda:'ARS',total:'100.00',condiciones:'Condiciones ficticias del subset',
    cuotas:[{numero:1,concepto:'Cuota explícita original',monto:'100.00',vencimiento:'2024-02-10'}]},autorizacion:null}],
  movimientos:[{tipo:'cobro',clave:'pago-'+key,registradoEn:`2024-01-04T${index?'11':'10'}:00:00.000Z`,operadorOriginal:'Operador documental ficticio',
   fecha:'2024-01-04',monto:'10.00',medio:'efectivo',concepto:'Cobro original ficticio '+key,referencia:'REF-'+key,acreditacion:null}]}}));
 const receipts=histories.map((h,index)=>{const m=h.fuente.movimientos[0],i=h.fuente.pasajero;return {tipo:'cobro',clave:'recibo-'+h.clave,
  registradoEn:m.registradoEn,secuencia:index+2,operadorOriginal:m.operadorOriginal,procedencia:{...provenance},fecha:m.fecha,
  vinculo:{unidad:'estudiantil',contratoCodigo:i.contratoCodigo,dni:i.dni,grupoId:i.grupoId,viajeId:i.viajeId},medio:m.medio,
  montoArsCentavos:'1000',conversion:index?null:{moneda:'USD',recibidoCentavos:'1',cotizacionMicros:'1000000000'},concepto:m.concepto,referencia:m.referencia};});
 const expense={tipo:'egreso',clave:'gasto-original',registradoEn:'2024-01-04T12:00:00.000Z',secuencia:4,
  operadorOriginal:'Operador documental ficticio',procedencia:{...provenance},moneda:'ARS',montoCentavos:'300',clase:'gasto',concepto:'Nafta ficticia documentada',referencia:'GASTO-ORIGINAL'};
 const tourism={tipo:'cobro',clave:'recibo-turismo',registradoEn:'2024-01-04T13:00:00.000Z',secuencia:5,
  operadorOriginal:'Operador documental ficticio',procedencia:{...provenance},fecha:'2024-01-04',
  vinculo:{unidad:'turismo',paqueteId:null,paquete:'Paquete ficticio documentado',cliente:null,tipoCobro:'sena'},
  medio:'qr',montoArsCentavos:'500',conversion:null,concepto:'Seña original ficticia',referencia:'QR-ORIGINAL'};
 const paquete={formato:1,procedencia:{...provenance},turno:{formato:1,procedencia:{...provenance},movimientosCompletos:true,
  sesion:{clave:'turno-subset',abiertaEn:'2024-01-04T08:00:00.000Z',abiertaPor:'Caja original ficticia',secuenciaApertura:1,
   cerradaEn:'2024-01-04T18:00:00.000Z',cerradaPor:'Caja original ficticia',secuenciaCierre:6,inicial:{ARS:'0',USD:'0'},observacion:''},
  movimientos:[...receipts,expense,tourism],arqueo:{
   ingresos:[{moneda:'USD',medio:'efectivo',centavos:'1'},{moneda:'ARS',medio:'efectivo',centavos:'1000'},{moneda:'ARS',medio:'qr',centavos:'500'}],
   ingresosPorUnidad:[{moneda:'USD',medio:'efectivo',unidad:'estudiantil',centavos:'1'},{moneda:'ARS',medio:'efectivo',unidad:'estudiantil',centavos:'1000'},{moneda:'ARS',medio:'qr',unidad:'turismo',centavos:'500'}],
   egresos:[{clave:expense.clave,moneda:'ARS',centavos:'300',tipo:'gasto'}],devoluciones:[],
   esperado:{ARS:'700',USD:'1'},contado:{ARS:'700',USD:'1'},diferencia:{ARS:'0',USD:'0'}}},
  historias:histories,vinculosCobros:histories.map(h=>({movimientoClave:'recibo-'+h.clave,historiaClave:h.clave,pagoClave:'pago-'+h.clave})),acreditaciones:[],bajas:[]};
 const context={paquete,lotePaquete:BATCH,historiaClave:'alpha'},prepared=prepare(histories[0].fuente,context);
 const current=randomUUID();await pool.query("insert into caja_sesiones(id,abierta_por,inicial) values($1,'admin','{\"ARS\":\"777\"}')",[current]);
 return {paquete,prepared,current,outsider,second};
}
async function story(c,f,key){const source=f.paquete.historias.find(h=>h.clave===key).fuente,context={paquete:f.paquete,lotePaquete:BATCH,historiaClave:key};return apply(c,source,{lote:prepare(source,context).loteHijo,cajaHistorica:context});}
async function reserve(c,f){const p=f.prepared,s=p.sesion,e=p.reserva;
 await c.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial,cerrada_en,cerrada_por,arqueo) values($1,$2,$3,$4,$5,$6,$7)`,
  [s.id,s.abierta_en,s.abierta_por,JSON.stringify(s.inicial),s.cerrada_en,s.cerrada_por,JSON.stringify(s.arqueo)]);
 await c.query('insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5)',[e.entidad,e.entidad_id,e.accion,e.actor_username,JSON.stringify(e.detalle)]);
 const expense=s.arqueo.egresos[0];
 await c.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,tipo,concepto,referencia,actor,creado_en) values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
  [expense.id,s.id,expense.moneda,expense.monto_centavos,expense.tipo,expense.concepto,expense.referencia,expense.actor,expense.creado_en]);
}
async function tourism(c,f){const m=f.paquete.turno.movimientos.find(m=>m.clave==='recibo-turismo');
 await c.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,moneda,medio,concepto,referencia,actor_username,created_at,caja_sesion_id,paquete_turismo_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo)
  values($1,null,$2,$3,'ARS',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[movementId(m.clave),m.fecha,m.montoArsCentavos,m.medio,m.concepto,m.referencia,ACTOR,m.registradoEn,
   f.prepared.sesion.id,m.vinculo.paqueteId,m.vinculo.paquete,m.vinculo.cliente,m.vinculo.tipoCobro]);
}
async function snapshot(c){return (await c.query(`select jsonb_build_object(
 'sesiones',(select coalesce(jsonb_agg(to_jsonb(s) order by id),'[]') from caja_sesiones s),
 'pagos',(select coalesce(jsonb_agg(to_jsonb(p) order by id),'[]') from pagos_manuales p),
 'egresos',(select coalesce(jsonb_agg(to_jsonb(e) order by id),'[]') from caja_egresos e),
 'cuentas',(select coalesce(jsonb_agg(to_jsonb(a) order by id),'[]') from cuentas_pasajeros a),
 'eventos',(select coalesce(jsonb_agg(to_jsonb(e) order by id),'[]') from eventos_administrativos e)) as datos`)).rows[0].datos;}

test('el subset original permite hijos faltantes y luego hijos/Turismo legítimos sin congelar el snapshot',async()=>{
 const pool=await poolFor();try{
  const f=await fixture(pool),source=JSON.stringify(f.paquete),current=(await pool.query('select to_jsonb(s) as datos from caja_sesiones s where id=$1',[f.current])).rows;
  await transact(pool,async c=>{await reserve(c,f);await story(c,f,'alpha');});
  assert.equal((await transact(pool,c=>story(c,f,'alpha'))).reaplicado,true,'beta y Turismo todavía pueden faltar');
  await transact(pool,async c=>{await story(c,f,'beta');await tourism(c,f);});
  for(const key of ['alpha','beta'])assert.equal((await transact(pool,c=>story(c,f,key))).reaplicado,true,'agregar otro movimiento original no invalida el replay anterior');
  assert.equal(JSON.stringify(f.paquete),source);assert.deepEqual((await pool.query('select to_jsonb(s) as datos from caja_sesiones s where id=$1',[f.current])).rows,current);
 }finally{await pool.close();}
});

test('replay rechaza movimientos ajenos materializados en la sesión original y no los repara',async t=>{
 const pool=await poolFor();try{
  const f=await fixture(pool),source=JSON.stringify(f.paquete);await transact(pool,async c=>{await reserve(c,f);await story(c,f,'alpha');});
  const baseline=await snapshot(pool);
  const cases=[
   ['cobro de otro pasajero no declarado',async c=>c.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,moneda,medio,concepto,referencia,actor_username,created_at,caja_sesion_id)
     values($1,$2,'2024-01-04',100,'ARS','efectivo','Cobro ajeno ficticio','EXTRA-PAX',$3,'2024-01-04T14:00:00Z',$4)`,[randomUUID(),f.outsider,ACTOR,f.prepared.sesion.id])],
   ['cobro Turismo no declarado',async c=>c.query(`insert into pagos_manuales(id,pasajero_id,fecha,monto_centavos,moneda,medio,concepto,referencia,actor_username,created_at,caja_sesion_id,paquete_turismo,cliente_turismo,tipo_cobro_turismo)
     values($1,null,'2024-01-04',100,'ARS','qr','Turismo ajeno ficticio','EXTRA-TURISMO',$2,'2024-01-04T14:00:00Z',$3,'Otro paquete ficticio',null,'sena')`,[randomUUID(),ACTOR,f.prepared.sesion.id])],
   ['egreso no declarado',async c=>c.query(`insert into caja_egresos(id,sesion_id,moneda,monto_centavos,tipo,concepto,referencia,actor,creado_en)
     values($1,$2,'ARS',5,'gasto','Egreso ajeno ficticio','EXTRA-EGRESO',$3,'2024-01-04T14:00:00Z')`,[randomUUID(),f.prepared.sesion.id,ACTOR])],
   ['egreso declarado alterado',async c=>adulterar(c,'update caja_egresos set monto_centavos=monto_centavos+1 where id=$1',[f.prepared.sesion.arqueo.egresos[0].id])],
   ['fecha de egreso declarado alterada un microsegundo',async c=>adulterar(c,"update caja_egresos set creado_en=creado_en+interval '0.000001 second' where id=$1",[f.prepared.sesion.arqueo.egresos[0].id])]
  ];
  for(const [name,edit] of cases)await t.test(name,async()=>{
   const c=await pool.connect();try{
    await c.query('begin');await edit(c);const contaminated=await snapshot(c);
    await assert.rejects(story(c,f,'alpha'),error=>{assert.ok(error.code==='EAA_HISTORICAL_CASH_CONTEXT'||error.code==='EAA_HISTORICAL_REVISIONS');return true;},'el replay no puede aceptar contaminación de otra persona/unidad');
    assert.deepEqual(await snapshot(c),contaminated,'el rechazo no borra ni repara datos ajenos al SAVEPOINT');
   }finally{await c.query('rollback');c.release();}
   assert.deepEqual(await snapshot(pool),baseline);assert.equal(JSON.stringify(f.paquete),source);
  });
 }finally{await pool.close();}
});
