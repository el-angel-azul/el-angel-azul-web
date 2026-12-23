const { randomUUID } = require('node:crypto');
const db = require('../../lib/db');
const accounts = require('../../lib/student-accounts');
const attention = require('../../lib/attention');
const ledger = require('../../lib/payments-ledger');
const fixture = require('./ficha-ficticia');

async function seedStudentDemo(pool, {withDeparture=false,withDelinquency=false,delinquencyDate=new Date(), structure=null,writeContractTerms,writePlanConditions}={}) {
  const first = async (sql, values) => (await pool.query(sql, values)).rows[0];
  const school = structure?.school ?? await first("insert into colegios(nombre, provincia) values('Colegio ficticio Villa Carlos Paz','Corrientes') returning id");
  const trip = structure?.trip ?? await first(`insert into viajes(legacy_id,categoria,nivel,destino,titulo,anio,estado,fecha_salida,fecha_regreso)
    values('demo-vcp','estudiantil','Primaria','Villa Carlos Paz 2027','Villa Carlos Paz Primaria 2027',2027,'activo','2027-09-15','2027-09-20') returning id`);
  const group = structure?.group ?? await first(`insert into grupos(legacy_id,viaje_id,colegio_id,curso,division,pasajeros_esperados)
    values('demo-vcp-grupo',$1,$2,'6°','A',4) returning id`, [trip.id, school.id]);
  const contract = structure?.contract ?? await first(`insert into contratos(legacy_id,codigo_contrato,viaje_id,grupo_id,estado)
    values('demo-vcp-contrato','66727',$1,$2,'activo') returning id,inscripcion_codigo`, [trip.id, group.id]);
  await pool.query("insert into numeracion_estudiantil(clave,siguiente) values('cliente',43187),($1,1)", ['contrato:' + contract.id]);

  const terms={
    revision:0, fecha_limite_pago:'2027-08-31', suscriptores:[
      {nombre:'Ana Suscriptora de Prueba',dni:'99006701'},
      {nombre:'Luis Suscriptor de Prueba',dni:'99006702'}
    ]
  };
  if(writeContractTerms) await writeContractTerms(contract.id,terms);
  else await require('../../lib/group-contract').save(contract.id,terms,'admin');

  let demoDeparture;
  if (withDeparture) {
    demoDeparture = await first(`insert into contingentes(viaje_id,nombre,fecha_salida,fecha_regreso)
      values($1,'Salida ficticia Villa Carlos Paz','2027-09-15','2027-09-20') returning id`,[trip.id]);
    await pool.query('insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)',
      [demoDeparture.id,group.id,trip.id]);
  }

  const shift = days => {
    const date = new Date(delinquencyDate);
    date.setUTCDate(date.getUTCDate()+days);
    return date.toISOString().slice(0,10);
  };
  if (withDelinquency) await require('../../lib/student-delinquency').configure(contract.id,{
    // Cubre también los planes de fecha fija, que empiezan el 10/09/2026, sin depender del día en que se corre.
    vigenteDesde:[shift(-40),'2026-09-01'].sort()[0], calendarioHasta:shift(400), diasHabiles:10, feriados:[shift(-28)]
  },'admin');
  const configured = [];
  for (const [count, amount] of [[2, 675000], [6, 248000], [12, 134000]]) {
    const plan = structure?.plans?.get(count) ?? await first('insert into planes_pago(contrato_id,nombre,cuotas) values($1,$2,$3) returning id', [contract.id, count + ' cuotas', count]);
    const current = (await accounts.plans()).find(row => row.id === plan.id);
    const delinquencyPlan = withDelinquency && count === 6;
    const conditions={
      version: current.version, planVersion: current.planVersion, moneda: 'ARS', total: String(count * amount),
      condiciones: delinquencyPlan
        ? 'Demostración de mora con una cuota vencida y cinco por vencer.'
        : 'Demostración. Vencimientos ficticios con última cuota en agosto de 2027.',
      cuotas: Array.from({length: count}, (_, i) => ({
        concepto: 'Cuota ' + (i + 1),
        vencimiento: delinquencyPlan ? shift(i===0?-35:i*30) : new Date(Date.UTC(2027, 8 - count + i, 10)).toISOString().slice(0, 10),
        segundoVencimiento: delinquencyPlan ? shift(i===0?-25:i*30+10) : new Date(Date.UTC(2027, 8 - count + i, 20)).toISOString().slice(0, 10),
        recargoSegundo: '20000', // Valor exclusivamente ficticio del escenario local.
        monto: String(amount)
      }))
    };
    configured.push(await (writePlanConditions
      ? writePlanConditions(plan.id,conditions) : accounts.configure(plan.id,conditions,'admin')));
  }

  const context = await db.contextoInscripcion({codigo: contract.inscripcion_codigo});
  for (const [index, name] of ['Lucía', 'Bruno', 'Sofía', 'Mateo'].entries()) {
    const plan = configured[index % configured.length];
    const data = fixture({colegioId: school.id, planPagoId: plan.id, documento: String(45996701 + index)});
    const record = await db.insertFichaPublica({
      ...data, pasajeroNombre: name, pasajeroApellido: 'Demo Villa Carlos Paz',
      pasajeroNacimiento: '2015-03-14', nivel: 'Primaria', destino: 'Villa Carlos Paz', grado: '6°',
      inscripcionCodigo: contract.inscripcion_codigo
    }, context);
    if (index === 3) break;
    const detail = await attention.ficha(record.id);
    const approved = await attention.review(record.id, {
      estado: 'aprobada', familiaConfirmo: true, version: detail.version,
      planVersion: plan.planVersion, planCondicionesVersion: plan.version
    }, 'admin');
    if (demoDeparture) await pool.query('update pasajeros set contingente_id=$1 where id=$2',[demoDeparture.id,approved.pasajeroId]);
    if (index === 1 && withDelinquency) {
      await attention.addNote('pasajeros',approved.pasajeroId,{
        id:randomUUID(),texto:'Seguimiento ficticio: la familia consultó en persona por su próxima visita a Caja.'
      },'admin');
    }
    if (index === 0) {
      const { pago } = await ledger.create({
        id: randomUUID(), pasajeroId: approved.pasajeroId, fecha: '2027-07-10',
        monto: '675000', medio: 'efectivo', concepto: 'Cobro ficticio cuota 1'
      }, 'admin');
      const summary = await accounts.summary(approved.pasajeroId);
      await accounts.allocate({id: randomUUID(), pagoId: pago.id, cuotaId: summary.cuotas[0].id, monto: '675000'}, 'admin');
    }
  }
}
module.exports = { seedStudentDemo };
