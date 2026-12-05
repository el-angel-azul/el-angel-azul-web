const {randomUUID}=require('node:crypto');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64');
const alternatePng=Buffer.from(require('./ficha-ficticia')({}).firma.split(',')[1],'base64');
async function seedLocalSignatures(pool,storage) {
 const db=require('../../lib/db'),attention=require('../../lib/attention');
 await require('./demo-estudiantil').seedStudentDemo(pool);
 const {rows:[first]}=await pool.query(`select p.id as passenger_id,f.id as ficha_id,p.contrato_id,g.colegio_id,c.inscripcion_codigo
  from pasajeros p join personas pe on pe.id=p.persona_id join inscripciones i on i.persona_id=p.persona_id
  join fichas_adhesion f on f.inscripcion_id=i.id join grupos g on g.id=p.grupo_id join contratos c on c.id=p.contrato_id
  where pe.nombre='Lucía'`);
 const path='firmas/'+randomUUID()+'.png';
 await storage.forBucket('fichas').put(path,png,'image/png');
 await pool.query("update fichas_adhesion set firma_storage_path=$2,firma_bucket='fichas' where id=$1",[first.ficha_id,path]);
 const plan=(await require('../../lib/student-accounts').plans()).find(item=>item.contrato_id===first.contrato_id&&item.cuotas===6);
 const data={...require('./ficha-ficticia')({colegioId:first.colegio_id,planPagoId:plan.id,documento:'45996999'}),
  pasajeroNombre:'Pasajero ajeno ficticio',pasajeroNacimiento:'2015-03-14',nivel:'Primaria',destino:'Villa Carlos Paz',grado:'6°',
  responsableNombre:'Responsable ajeno ficticio',responsableNumeroDocumento:'22345678',responsableCuilCuit:'20223456785',responsableEmail:'otra-familia@example.invalid',inscripcionCodigo:first.inscripcion_codigo};
 const context=await db.contextoInscripcion({codigo:first.inscripcion_codigo});
 const form=await db.insertFichaPublica(data,context),detail=await attention.ficha(form.id);
 const approved=await attention.review(form.id,{estado:'aprobada',familiaConfirmo:true,version:detail.version,planVersion:plan.planVersion,planCondicionesVersion:plan.version},'admin');
 return {first,other:{passenger_id:approved.pasajeroId,ficha_id:form.id},path,png,alternatePng};
}
module.exports={seedLocalSignatures,png,alternatePng};
