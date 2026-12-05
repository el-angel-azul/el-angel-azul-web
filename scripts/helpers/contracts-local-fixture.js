// Contrato y destino totalmente ficticios, con referencias explícitas para ensayos locales.
async function seedLocalContractTarget(pool) {
  const prior=await require('./local-import-fixture').seedLocalImportTarget(pool);
  const {rows:[pax]}=await pool.query('select * from pasajeros where id=$1',[prior.passengerId]);
  await pool.query("update viajes set fecha_salida='2027-11-10',fecha_regreso='2027-11-17' where id=$1",[pax.viaje_id]);
  const source={codigo:'HIST-FICTICIO-001',fecha_creacion:'2025-01-01',estado:'activo',grupo_id:pax.grupo_id,viaje_id:pax.viaje_id,producto_id:pax.viaje_id,
    fecha_salida:'2027-11-10',fecha_regreso:'2027-11-17',revision_suscriptores:1,
    suscriptores:[{nombre:'Suscriptor ficticio uno',dni:'99001101',telefono:'',email:''},{nombre:'Suscriptor ficticio dos',dni:'99001102',telefono:'',email:''}],
    fecha_limite_pago:'2027-10-10',inscripcion_abierta:false,
    planes:[6,12,24].map((count,index)=>({clave:'plan-explicito-'+count,nombre:'Plan ficticio '+count,version:index+2,activo:true,moneda:'ARS',
      total:(count*100)+'.00',condiciones:'Condiciones explícitas del plan '+count,cuotas:Array.from({length:count},(_,i)=>({numero:i+1,concepto:'Cuota explícita '+(i+1),
        monto:'100.00',vencimiento:String(2025+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0')+'-10'}))})),
    procedencia:{fuente:'Documento reservado de ensayo',referencia:'Referencia ficticia privada HC-001'},
    servicios:'Servicios históricos explícitos del documento ficticio',condiciones:'Condiciones históricas explícitas pendientes de verificar PDF'};
  return {source,prior,pax};
}
module.exports={seedLocalContractTarget};
