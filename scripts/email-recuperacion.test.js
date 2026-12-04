const test=require('node:test'),assert=require('node:assert/strict');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria'});
const db=require('../lib/db'),fixture=require('./helpers/ficha-ficticia'),{crearPoolLocal}=require('./helpers/pglite-pool');

test('activar correo no recupera fichas sin configurar, errores, envíos confirmados ni pendientes fuera de la ventana idempotente',async()=>{
 const pool=await crearPoolLocal();db.__test.setPool(pool);
 try {
  const school=(await pool.query("insert into colegios(nombre) values('Colegio ficticio de correo') returning id")).rows[0].id;
  await pool.query("insert into viajes(categoria,nivel,destino,titulo,anio,estado) values('estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo')");
  const cases=[['sin_configurar',1,false],['pendiente',1,false],['pendiente',25,false],['error',1,false],['enviado',1,true],['pendiente',22,false],['pendiente',1,true]],ids=[];
  for(let i=0;i<cases.length;i++){
   const saved=await db.insertFichaPublica(fixture({colegioId:school,documento:String(45111660+i)}),{});ids.push(saved.id);
   const [state,hours,sent]=cases[i];
   await pool.query("update fichas_adhesion set email_estado=$2,created_at=now()-($3::int*interval '1 hour'),email_enviado_at=case when $4::boolean then now() else null end where id=$1",[saved.id,state,hours,sent]);
  }
  assert.deepEqual((await db.listFichaEmailsPendientes()).map(row=>row.id),[ids[5],ids[1]]);
  assert.deepEqual((await db.listFichaEmailsPendientes(1)).map(row=>row.id),[ids[5]]);

  await pool.query("update fichas_adhesion set created_at=(select created_at from fichas_adhesion where id=$1) where id=$2", [ids[5], ids[1]]);
  const [first] = await db.listFichaEmailsPendientes(1);
  const [second] = await db.listFichaEmailsPendientes(1, first);
  assert.deepEqual([first.id, second.id], [ids[1], ids[5]].sort());
  assert.equal(first.cursor_fecha, second.cursor_fecha);
  assert.deepEqual(await db.listFichaEmailsPendientes(1, second), []);

  const recoveredId = ids[5];
  await db.setFichaEmailResultado(recoveredId, { estado: "enviado" });
  await db.setFichaEmailResultado(recoveredId, { estado: "error", error: "Respuesta tardía" });
  const [confirmed] = await db.listFichasAdmin(recoveredId);
  assert.equal(confirmed.email_estado, "enviado");
  assert.equal(confirmed.email_error, "");
  assert.deepEqual((await db.listFichaEmailsPendientes()).map(row=>row.id),[ids[1]]);

  await db.setFichaEmailResultado(recoveredId, { estado: "error", error: "Error de reenvío", reenvio: true });
  const [resend] = await db.listFichasAdmin(recoveredId);
  assert.equal(resend.email_estado, "error");
  assert.equal(resend.email_error, "Error de reenvío");
 } finally {await pool.close();}
});
