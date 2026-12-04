// Un destino ficticio sin historial financiero para probar el ensayo aislado.
async function seedLocalImportTarget(pool) {
  const first=async(sql,args)=>(await pool.query(sql,args)).rows[0];
  const school=await first("insert into colegios(nombre) values('Colegio ficticio del ensayo de importación') returning id");
  const trip=await first(`insert into viajes(legacy_id,categoria,destino,titulo,anio,estado)
    values('import-local-trip','estudiantil','Bariloche','Viaje ficticio del ensayo',2027,'activo') returning id`);
  const group=await first(`insert into grupos(legacy_id,viaje_id,colegio_id,curso,division)
    values('import-local-group',$1,$2,'5','A') returning id`,[trip.id,school.id]);
  const contract=await first(`insert into contratos(viaje_id,grupo_id,codigo_contrato,estado)
    values($1,$2,'70027','activo') returning id`,[trip.id,group.id]);
  const plan=await first("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio del ensayo',2) returning id",[contract.id]);
  const cronograma=[{numero:1,concepto:'Primera cuota ficticia',vencimiento:'2027-06-10',monto_centavos:'4000',segundo_vencimiento:'2027-06-20',recargo_segundo_centavos:'0'},
    {numero:2,concepto:'Segunda cuota ficticia',vencimiento:'2027-07-10',monto_centavos:'6001'}];
  await pool.query(`insert into condiciones_planes(plan_id,version,moneda,total_centavos,cronograma,condiciones,actor_username)
    values($1,1,'ARS',10001,$2::jsonb,'Condiciones ficticias del ensayo','admin')`,[plan.id,JSON.stringify(cronograma)]);
  const person=await first("insert into personas(nombre,apellido,numero_documento) values('Pasajero ficticio','Ensayo reservado','00990070') returning id");
  const passenger=await first(`insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado)
    values($1,$2,$3,$4,$5,'activo') returning id`,[person.id,trip.id,group.id,contract.id,plan.id]);
  const tables={
    PASAJEROS:[['contrato_codigo','pasajero_dni','pasajero_tipo_doc','grupo_codigo','viaje_codigo','total_personalizado'],
      ['70027','00990070','DNI','import-local-group','import-local-trip','100,01']],
    VIAJES_GRUPOS:[['grupo_codigo','viaje_codigo','total_viaje'],['import-local-group','import-local-trip','100,01']],
    CUOTAS:[['contrato_codigo','pasajero_dni','cuota_numero','cuota_monto','cuota_vencimiento','cuota_estado','cuota_segundo_vencimiento','cuota_segundo_importe'],
      ['70027','00990070','1','40','10/06/2027','pagada','20/06/2027','40'],
      ['70027','00990070','2','60,01','10/07/2027','pagada','','']],
    PAGOS:[['contrato_codigo','pasajero_dni','pago_fecha','pago_monto','pago_medio','pago_estado','cuota_asociada','pago_imputaciones'],
      ['70027','00990070','01/06/2027','10','Efectivo','anulado','2',''],
      ['70027','00990070','02/06/2027','100,01','Efectivo','confirmado','',JSON.stringify([{cuota_numero:'1',monto:'40'},{cuota_numero:'2',monto:'60,01'}])]]
  };
  const hojas=Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,Object.fromEntries(rows.flatMap((row,r)=>
    row.map((value,c)=>[String.fromCharCode(65+c)+(r+1),{t:'s',v:value}])))]));
  return {passengerId:passenger.id,tables,hojas};
}
module.exports={seedLocalImportTarget};
