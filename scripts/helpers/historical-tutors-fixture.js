// Una solicitud ficticia completa; el pasajero ya existe y no tiene familia vinculada.
async function seedHistoricalTutorTarget(pool) {
  const {passengerId}=await require('./local-import-fixture').seedLocalImportTarget(pool);
  const {rows:[p]}=await pool.query(`select p.persona_id,p.grupo_id,p.viaje_id,p.contrato_id,pe.nombre,pe.apellido
    from pasajeros p join personas pe on pe.id=p.persona_id where p.id=$1`,[passengerId]);
  const source={formato:1,procedencia:{fuente:'Solicitud ficticia original',referencia:'Referencia privada ficticia'},
    solicitudes:[{clave:'solicitud-ficticia-uno',pasajero:{contratoCodigo:'70027',dni:'00990070',grupoId:p.grupo_id,
      viajeId:p.viaje_id,nombre:p.nombre,apellido:p.apellido},tutor:{nombre:'María',apellido:'Prueba',tipoDocumento:'DNI',
      numeroDocumento:'12345678',cuilCuit:'20123456786',celular:'3794123456',email:'familia@example.com',parentesco:'Madre',
      aceptaCondiciones:true},registradoEn:'2025-03-04T13:14:15.123Z',operadorOriginal:'operador_original_ficticio'}]};
  return {source,passengerId,personId:p.persona_id};
}
module.exports={seedHistoricalTutorTarget};
