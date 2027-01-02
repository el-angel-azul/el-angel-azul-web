// Baja automática por mora (dueño, 01/2027; migración 0094). Nace apagada y solo Total la enciende.
// A quién le corresponde lo decide student-planned-withdrawals.js; acá están el encendido, las pausas,
// los feriados y la corrida diaria. Ninguna consulta de pantalla da bajas: solo «run», desde la tarea diaria.
const {randomUUID} = require('node:crypto');
const db = require('./db');
const accounts = require('./student-accounts');
const withdrawals = require('./student-withdrawals');
const planned = require('./student-planned-withdrawals');
const {todayInCordoba} = require('./student-delinquency');
const fail = (message,statusCode=400) => Object.assign(new Error(message),{statusCode});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTOR = 'Sistema';
// Un número confirmado en la pantalla vale una semana: después hay que volver a mirar la lista.
const CONFIRMATION_DAYS = 7;

async function transaction(run) {
  const client = await db.getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
const audit = (client,entity,id,action,actor,details) => client.query(
  'insert into eventos_administrativos(entidad,entidad_id,accion,actor_username,detalle) values($1,$2,$3,$4,$5::jsonb)',
  [entity,id,action,actor,JSON.stringify(details)]);

function text(value,min,max,message) {
  const result = typeof value==='string' ? value.trim() : '';
  if (result.length<min || result.length>max) throw fail(message);
  return result;
}
const isDate = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
const plusDays = (date,days) => new Date(Date.parse(date)+days*86_400_000).toISOString().slice(0,10);
const due = async (client,options) => (await planned.assess(client,options)).filter(row=>row.situacion==='corresponde');

async function status(today=todayInCordoba(),client=db.getPool()) {
  const {rows:[row]} = await client.query(`select c.activa,c.limite,c.confirmadas,c.confirmadas_el::text,c.actor,c.actualizado_en,
      exists(select 1 from calendarios_feriados where anio=$1) as calendario,
      (select to_jsonb(r) from (select fecha::text,estado,previstas,dadas,errores,iniciada_en from corridas_bajas_automaticas
        order by iniciada_en desc limit 1) r) as ultima
    from configuracion_bajas_automaticas c`,[Number(today.slice(0,4))]);
  return {...row,anio:Number(today.slice(0,4))};
}

// Encender exige el número que Total tiene a la vista. Si la lista cambió mientras tanto, hay que volver a mirarla.
async function configure(input,actor,{today=todayInCordoba()}={}) {
  if (typeof input?.activa!=='boolean') throw fail('Elegí si la baja automática queda encendida o apagada.');
  return transaction(async client=>{
    const {rows:[before]} = await client.query('select activa,limite from configuracion_bajas_automaticas for update');
    if (!input.activa) {
      await client.query(`update configuracion_bajas_automaticas set activa=false,confirmadas=null,confirmadas_el=null,actor=$1,actualizado_en=now()`,[actor]);
      await audit(client,'baja_automatica',null,'apagar',actor,{antes:before});
      return status(today,client);
    }
    const limit = input.limite ?? before.limite;
    if (!Number.isInteger(limit) || limit<1 || limit>200) throw fail('El límite por día va de 1 a 200 bajas.');
    const current = await status(today,client);
    if (!current.calendario) throw fail(`Primero cargá los feriados de ${current.anio}: sin ese calendario el sistema no da bajas.`,409);
    const count = (await due(client,{today})).length;
    if (input.confirmadas!==count) throw fail(`La lista cambió: hoy se darían ${count} bajas. Revisala y volvé a confirmar.`,409);
    await client.query(`update configuracion_bajas_automaticas set activa=true,limite=$1,confirmadas=$2,confirmadas_el=$3,actor=$4,actualizado_en=now()`,
      [limit,count,today,actor]);
    await audit(client,'baja_automatica',null,before.activa?'confirmar':'encender',actor,{limite:limit,confirmadas:count});
    return status(today,client);
  });
}

// Reemplaza el calendario completo de un año, del actual o del siguiente.
async function saveHolidays(input,actor,{today=todayInCordoba()}={}) {
  const year = input?.anio, current = Number(today.slice(0,4));
  if (year!==current && year!==current+1) throw fail(`Se cargan los feriados de ${current} o de ${current+1}.`);
  const source = text(input.fuente,3,300,'Indicá de qué página oficial salieron las fechas.');
  if (!Array.isArray(input.feriados) || !input.feriados.length || input.feriados.length>60) throw fail('Cargá la lista completa de feriados del año.');
  const rows = input.feriados.map(row=>({fecha:row?.fecha,nombre:text(row?.nombre,3,120,'Cada feriado lleva su fecha y su nombre.')}));
  if (rows.some(row=>!isDate(row.fecha) || Number(row.fecha.slice(0,4))!==year)) throw fail(`Revisá las fechas: todas tienen que ser de ${year}.`);
  if (new Set(rows.map(row=>row.fecha)).size!==rows.length) throw fail('Hay una fecha repetida.');
  if (input.completo!==true) throw fail('Confirmá que es la lista completa del año.');
  return transaction(async client=>{
    await client.query(`insert into calendarios_feriados(anio,fuente,actor) values($1,$2,$3)
      on conflict(anio) do update set fuente=excluded.fuente,actor=excluded.actor,actualizado_en=now()`,[year,source,actor]);
    const {rows:before} = await client.query('delete from feriados where anio=$1 returning fecha::text,nombre',[year]);
    await client.query('insert into feriados(fecha,anio,nombre) select fecha,$1,nombre from jsonb_to_recordset($2::jsonb) as x(fecha date,nombre text)',
      [year,JSON.stringify(rows)]);
    await audit(client,'baja_automatica',null,'cargar_feriados',actor,{anio:year,fuente:source,antes:before,despues:rows});
    return {anio:year,cargados:rows.length};
  });
}

// Una pausa nueva reemplaza a la abierta. Sin «hasta», solo la levanta.
async function pause(input,actor,{today=todayInCordoba()}={}) {
  const passengerId = input?.pasajeroId;
  if (typeof passengerId!=='string' || !UUID.test(passengerId)) throw fail('Pasajero no válido.');
  const lift = input.levantar===true;
  const reason = lift ? null : text(input.motivo,3,500,'Escribí qué se acordó con la familia (de 3 a 500 caracteres).');
  if (!lift && (!isDate(input.hasta) || input.hasta<today || input.hasta>plusDays(today,366))) throw fail('Elegí hasta qué día vale la pausa, desde hoy y hasta un año.');
  return transaction(async client=>{
    const {rows:[passenger]} = await client.query(`select p.id from pasajeros p join viajes v on v.id=p.viaje_id
      where p.id=$1 and v.categoria in ('estudiantil','mixto') for update of p`,[passengerId]);
    if (!passenger) throw fail('No encontramos ese pasajero.',404);
    const {rows:[open]} = await client.query(`update pausas_baja set levantada_por=$2,levantada_en=now()
      where pasajero_id=$1 and levantada_en is null returning id,hasta::text`,[passengerId,actor]);
    if (open) await audit(client,'pausa_baja',open.id,'levantar',actor,{pasajero_id:passengerId});
    if (lift) {
      if (!open) throw fail('Ese pasajero no tiene una pausa abierta.',409);
      return {pausa:null};
    }
    const {rows:[saved]} = await client.query(`insert into pausas_baja(pasajero_id,hasta,motivo,actor)
      values($1,$2,$3,$4) returning id,hasta::text,motivo,actor`,[passengerId,input.hasta,reason,actor]);
    await audit(client,'pausa_baja',saved.id,'pausar',actor,{pasajero_id:passengerId,hasta:saved.hasta});
    return {pausa:saved};
  });
}

const shown = date => date.split('-').reverse().join('/');
const pesos = cents => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(Number(cents)/100);

// Con el pasajero bloqueado vuelve a leer todo: un pago, un comprobante o una pausa que entró recién frena la baja.
async function withdraw(passengerId,runId,today) {
  return transaction(async client=>{
    const {rows:[config]} = await client.query('select activa from configuracion_bajas_automaticas for share');
    if (!config.activa) return false;
    await client.query('select id from pasajeros where id=$1 for update',[passengerId]);
    const [row] = await due(client,{today,passengerId});
    if (!row) return false;
    const account = await accounts.summaryWithClient(client,passengerId,today);
    const {cuota} = row, id = randomUUID();
    const reason = `Baja automática por mora: la cuota ${cuota.numero}, con vencimiento el ${shown(cuota.vencimiento)}, siguió impaga 5 días hábiles después del 15 del segundo mes.`;
    const decision = `En mora desde el ${shown(row.mora_desde)}. 15 del segundo mes: ${shown(row.segundo_15)}. Corresponde la baja desde el ${shown(row.baja_desde)}. `+
      `Deuda de la cuota: ${pesos(cuota.a_pagar_centavos)}${cuota.recargo_centavos==='0'?'':`, con ${pesos(cuota.recargo_centavos)} de recargo`}.`;
    await client.query(`insert into solicitudes_baja(id,pasajero_id,canal,motivo,registrada_por,estado,decidida_por,decidida_en,decision,nombre_autoriza,cuenta_al_decidir)
      values($1,$2,'automatica',$3,$4,'autorizada',$4,now(),$5,'Regla de baja automática',$6::jsonb)`,
      [id,passengerId,reason,ACTOR,decision,JSON.stringify(withdrawals.accountSnapshot(account))]);
    await client.query(`insert into bajas_ejecutadas(solicitud_id,pasajero_id,liquidacion_id,saldo_cancelado_centavos,devolucion_pendiente_centavos,ejecutada_por,deuda_vencida_centavos)
      values($1,$2,null,$3,0,$4,$5)`,[id,passengerId,account.saldo_centavos,ACTOR,withdrawals.overdueDebt(account)]);
    await client.query(`insert into bajas_automaticas(solicitud_id,cuota_id,corrida_id,mora_desde,segundo_15,baja_desde,a_pagar_centavos,recargo_centavos)
      values($1,$2,$3,$4,$5,$6,$7,$8)`,[id,cuota.id,runId,row.mora_desde,row.segundo_15,row.baja_desde,cuota.a_pagar_centavos,cuota.recargo_centavos]);
    await client.query("update pasajeros set estado='baja' where id=$1",[passengerId]);
    await audit(client,'solicitud_baja',id,'ejecutar_baja',ACTOR,{automatica:true,cuota:cuota.numero,baja_desde:row.baja_desde});
    if (accounts.automaticDelinquencyHistory()) await accounts.recordDelinquencyTransition(client,passengerId,today,account.mora);
    return true;
  });
}

// La tarea diaria. Repetirla es inofensivo: quien ya está de baja sale de la lista. Si un día no corrió,
// la siguiente toma a todos los que llegaron a la fecha mientras tanto.
async function run({today=todayInCordoba()}={}) {
  const pool = db.getPool();
  const config = await status(today,pool);
  if (!config.activa) return {estado:'apagada',previstas:0,dadas:0,errores:0};
  const {rows:[{id}]} = await pool.query("insert into corridas_bajas_automaticas(fecha,estado) values($1,'en_curso') returning id",[today]);
  const result = {estado:'completa',previstas:0,dadas:0,errores:0};
  try {
    if (!config.calendario) result.estado = 'sin_calendario';
    else {
      const rows = await due(pool,{today});
      result.previstas = rows.length;
      const confirmed = config.confirmadas_el && today<=plusDays(config.confirmadas_el,CONFIRMATION_DAYS) ? config.confirmadas : 0;
      if (rows.length>Math.max(config.limite,confirmed)) result.estado = 'frenada';
      else {
        for (const row of rows) {
          try { if (await withdraw(row.id,id,today)) result.dadas++; }
          catch (error) {
            result.errores++;
            console.error('Baja automática sin completar',error.code||error.message);
          }
        }
        // El número confirmado sirve para una sola corrida; un error lo conserva para reintentar.
        if (!result.errores) await pool.query('update configuracion_bajas_automaticas set confirmadas=null,confirmadas_el=null where confirmadas_el is not distinct from $1::date',[config.confirmadas_el]);
      }
    }
    if (result.errores) result.estado = 'con_errores';
  } catch (error) {
    Object.assign(result,{estado:'con_errores',errores:result.errores+1});
    console.error('La corrida de bajas automáticas no terminó',error.code||error.message);
  }
  await pool.query('update corridas_bajas_automaticas set estado=$2,previstas=$3,dadas=$4,errores=$5,terminada_en=now() where id=$1',
    [id,result.estado,result.previstas,result.dadas,result.errores]);
  return result;
}

module.exports = {status,configure,saveHolidays,pause,run};
