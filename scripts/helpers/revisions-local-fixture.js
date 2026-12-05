// Historia y destino completamente ficticios para pruebas locales; no consulta servicios.
const {seedLocalImportTarget}=require('./local-import-fixture');
async function seedLocalRevisionsTarget(pool) {
 const fixture=await seedLocalImportTarget(pool);
 const p=(await pool.query('select p.*,c.codigo_contrato from pasajeros p join contratos c on c.id=p.contrato_id where p.id=$1',[fixture.passengerId])).rows[0];
 const historia={formato:1,pasajero:{contratoCodigo:p.codigo_contrato,dni:'00990070',grupoId:p.grupo_id,viajeId:p.viaje_id,planAsignadoId:p.plan_pago_id},procedencia:{fuente:'Archivo reservado ficticio',referencia:'Referencia secreta documental ficticia'},revisiones:[
   {clave:'revision-original',numero:1,creadaEn:'2024-01-01T10:00:00.000Z',plan:{nombre:'Plan explícito original',version:3,moneda:'ARS',total:'100',condiciones:'Condiciones ficticias originales',cuotas:[{numero:1,concepto:'Primera original',vencimiento:'2024-02-10',monto:'40'},{numero:2,concepto:'Saldo original',vencimiento:'2024-03-10',monto:'60'}]},autorizacion:null},
   {clave:'revision-autorizada',numero:2,creadaEn:'2024-02-02T10:00:00.000Z',plan:{nombre:'Plan explícito autorizado',version:7,moneda:'ARS',total:'120',condiciones:'Condiciones ficticias autorizadas',cuotas:[{numero:1,concepto:'Primera revisada',vencimiento:'2024-04-10',monto:'50'},{numero:2,concepto:'Saldo revisado',vencimiento:'2024-05-10',monto:'70'}]},autorizacion:{clave:'autorizacion-documentada',motivo:'Pedido ficticio documentado',solicitadaEn:'2024-01-30T10:00:00.000Z',solicitadaPor:'Operador reservado original',autoridad:'Dueño ficticio documental',decision:'Decisión ficticia explícita',decididaEn:'2024-02-01T10:00:00.000Z',decididaPor:'Operador reservado original',aplicadaPor:'Operador reservado original',fuente:'Autorización ficticia original',referencia:'Referencia secreta autorización ficticia',pagosArrastrados:['cobro-anterior'],creditoPorCuota:[{numero:1,monto:'25'},{numero:2,monto:'15'}],totalCobrado:'40',saldoAnterior:'60',nuevoSaldo:'80'}}
  ],movimientos:[
   {tipo:'cobro',clave:'cobro-anterior',registradoEn:'2024-01-04T10:00:00.000Z',operadorOriginal:'Operador reservado original',fecha:'2024-01-04',monto:'40',medio:'transferencia',concepto:'Cobro previo ficticio',referencia:'REF-ORIGINAL',acreditacion:'pendiente'},
   {tipo:'imputacion',clave:'imputacion-anterior',registradoEn:'2024-01-04T11:00:00.000Z',operadorOriginal:'Operador reservado original',pagoClave:'cobro-anterior',revision:1,cuotaNumero:1,monto:'30'},
   {tipo:'cobro',clave:'cobro-posterior',registradoEn:'2024-03-01T10:00:00.000Z',operadorOriginal:'Operador reservado original',fecha:'2024-03-01',monto:'20',medio:'efectivo',concepto:'Cobro posterior ficticio',referencia:'REF-POSTERIOR',acreditacion:null},
   {tipo:'imputacion',clave:'imputacion-posterior',registradoEn:'2024-03-01T11:00:00.000Z',operadorOriginal:'Operador reservado original',pagoClave:'cobro-posterior',revision:2,cuotaNumero:2,monto:'15'}
  ]};
 return {...fixture,historia,source:historia,contractId:p.contrato_id,originalPlan:p.plan_pago_id};
}
module.exports={seedLocalRevisionsTarget};
