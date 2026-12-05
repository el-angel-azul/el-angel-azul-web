// Fuentes y vínculos explícitos, exclusivamente ficticios, para pruebas de copia local.
const db=require('../../lib/db');
async function seedHistoricalGroupTarget(pool){const f=await require('./revisions-local-fixture').seedLocalRevisionsTarget(pool);db.__test.setPool(pool);const c=await pool.connect();try{await c.query('BEGIN');await require('./historical-revisions').applyHistoricalRevisions(c,f.source,{lote:'grupo-asof-ficticio'});await c.query('COMMIT');}finally{c.release();}
 // La fuente ficticia de numeración declara el instante original. No se infiere de nombres.
 const {rows:[target]}=await pool.query('select p.*,g.colegio_id,pe.nombre,pe.apellido from pasajeros p join grupos g on g.id=p.grupo_id join personas pe on pe.id=p.persona_id where p.id=$1',[f.passengerId]);
 const {rows:[contract]}=await pool.query('update contratos set inscripcion_abierta=true where id=$1 returning inscripcion_codigo',[f.contractId]);
 const data=require('./ficha-ficticia')({colegioId:target.colegio_id,planPagoId:f.originalPlan,documento:'00990070'});data.pasajeroNombre=target.nombre;data.pasajeroApellido=target.apellido;
 const pending=await db.insertFichaPublica(data,await db.contextoInscripcion({codigo:contract.inscripcion_codigo}));
 // Estado documental de prueba explícito; no se ejecuta una aprobación real ni se altera la cuenta importada.
 await pool.query('update inscripciones set pasajero_id=$2 where id=(select inscripcion_id from fichas_adhesion where id=$1)',[pending.id,f.passengerId]);await pool.query("update fichas_adhesion set estado_revision='aprobada' where id=$1",[pending.id]);
 const numbers={formato:1,procedencia:{fuente:'Numeración original ficticia',referencia:'Referencia privada no exportable'},entradas:[{contratoCodigo:'70027',dni:'00990070',grupoId:target.grupo_id,viajeId:target.viaje_id,numeroCliente:'43000',registradoEn:'2023-12-31T10:00:00.000Z',operadorOriginal:'Operador privado ficticio',individual:{numero:'70027-07',correlativo:'7',fichaId:pending.id}}]};
 const nc=await pool.connect();try{await nc.query('BEGIN');await require('./historical-identifiers').applyHistoricalIdentifiers(nc,numbers,{lote:'numeros-grupo-ficticio'});await nc.query('COMMIT');}finally{nc.release();}
 return {...f,pool};}
const labels=['Contrato|Numero','Nombre privado','Contrato|Importe','Montos|Pagos','Montos|Deuda Total','Vencidas|Deuda'];
const sourceRows=rows=>[labels,[],...(rows||[['70027-07','120','60','60','0']]).map(([code,...values])=>[code,'NOMBRE PRIVADO FICTICIO',...values])];
function wireCells(rows){return Object.fromEntries(sourceRows(rows).flatMap((row,r)=>row.flatMap((v,c)=>c===1?[]:[[String.fromCharCode(65+c)+(r+1),{t:'s',v}]])));}
module.exports={seedHistoricalGroupTarget,sourceRows,wireCells};
