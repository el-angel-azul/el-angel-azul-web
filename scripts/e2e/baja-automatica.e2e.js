// Total carga los feriados, enciende la baja automática y una tarea con clave la corre; después se carga la liquidación.
require('../helpers/sin-secretos');
const clave='clave-ficticia-de-prueba-0123456789-abcdef';
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'pglite-en-memoria',EAA_POSTGRES_MIGRATION_ENABLED:'true',EAA_TAREAS_CLAVE:clave,
  EAA_ADMIN_PASSWORD:'Prueba-local-automatica-42',EAA_AGENTE1_PASSWORD:'Prueba-local-total-42',EAA_AGENTE2_PASSWORD:'Prueba-local-tesoreria-42'});
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {crearPoolLocal}=require('../helpers/pglite-pool');
const {inscriptoEl}=require('../helpers/inscripto-el');
const {cambiarCuenta}=require('../helpers/cuenta-administracion');
const db=require('../../lib/db'),accounts=require('../../lib/student-accounts');
const {todayInCordoba}=require('../../lib/student-delinquency');
const {createAppServer}=require('../../server');

async function seed(pool,anio) {
  const one=async(sql,params)=>(await pool.query(sql,params)).rows[0].id;
  const school=await one("insert into colegios(nombre) values('Colegio ficticio') returning id");
  const trip=await one("insert into viajes(categoria,destino,titulo,fecha_salida) values('estudiantil','Destino ficticio','Viaje ficticio','2031-09-15') returning id");
  const group=await one("insert into grupos(viaje_id,colegio_id,curso,division) values($1,$2,'5','A') returning id",[trip,school]);
  const contract=await one("insert into contratos(viaje_id,grupo_id,codigo_contrato,estado) values($1,$2,'FICTICIO-1','activo') returning id",[trip,group]);
  const plan=await one("insert into planes_pago(contrato_id,nombre,cuotas) values($1,'Plan ficticio',2) returning id",[contract]);
  const current=(await accounts.plans()).find(row=>row.id===plan);
  const terms=await accounts.configure(plan,{version:current.version,planVersion:current.planVersion,moneda:'ARS',total:'300000',cuotas:[
    {concepto:'Cuota 1',vencimiento:`${anio-1}-05-10`,monto:'150000'},{concepto:'Cuota 2',vencimiento:'2031-03-10',monto:'150000'}]},'admin');
  const passengers={};
  for(const [index,apellido] of ['Impaga Ficticia','Acordada Ficticia'].entries()) {
    const person=await one("insert into personas(nombre,apellido,numero_documento) values('Prueba',$1,$2) returning id",[apellido,String(47980001+index)]);
    const id=passengers[apellido]=await one("insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) values($1,$2,$3,$4,$5,'activo') returning id",[person,trip,group,contract,plan]);
    await inscriptoEl(pool,`${anio-2}-02-05`,()=>accounts.confirm(id,{planId:plan,version:terms.version,planVersion:terms.planVersion},'admin'));
  }
  for(const [username,perfil] of [['agente1','total'],['agente2','tesoreria']])
    await pool.query("insert into admin_usuarios(username,nombre,rol,perfil_asignado) values($1,$1,'agencia',$2) on conflict(username) do update set perfil_asignado=excluded.perfil_asignado",[username,perfil]);
  return passengers;
}

async function run() {
  const pool=process.env.EAA_TEST_POSTGRES_LOCAL==='1'?await require('../helpers/postgres-local').crearPostgresLocal():await crearPoolLocal();
  db.__test.setPool(pool);
  const server=createAppServer(),hoy=todayInCordoba(),anio=Number(hoy.slice(0,4));
  let browser;
  try {
    const passengers=await seed(pool,anio);
    // Empieza sin el calendario del año, corra cuando corra.
    await pool.query('delete from feriados where anio=$1',[anio]);await pool.query('delete from calendarios_feriados where anio=$1',[anio]);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
    const context=await browser.newContext({viewport:{width:1440,height:1400}});
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>errors.push(error.message));
    const foto=async nombre=>{if(process.env.E2E_SCREENSHOTS) await page.screenshot({path:`${process.env.E2E_SCREENSHOTS}/automatica-${nombre}.png`});};
    const tarea=async headers=>context.request.post(origin+'/api/tareas/bajas-automaticas',{headers});
    const estado=async id=>(await pool.query('select estado from pasajeros where id=$1',[id])).rows[0].estado;
    const lista=origin+'/admin/#/admin/atencion?vista=mora&estado=bajas-previstas';
    await page.goto(origin+'/admin/');

    // Caja con administración pausa a quien acordó una fecha, pero no puede encender la baja.
    await cambiarCuenta(page,origin,'agente2');
    await page.goto(lista);
    const aviso=page.locator('[data-planned-withdrawals]');
    await aviso.getByText(/La baja automática está apagada/).waitFor();
    await aviso.getByRole('alert').getByText(`Falta el calendario de feriados de ${anio}.`).waitFor();
    assert.equal(await page.locator('[data-automatic-withdrawals]').count(),0);
    const acordada=page.getByRole('row').filter({hasText:'Acordada Ficticia'}),impaga=page.getByRole('row').filter({hasText:'Impaga Ficticia'});
    await acordada.getByText('Pausar la baja',{exact:true}).click();
    const hasta=new Date(Date.parse(hoy)+20*86400000).toISOString().slice(0,10);
    await acordada.getByLabel('Hasta qué día').fill(hasta);
    await acordada.getByLabel('Qué se acordó').fill('Paga cuando cobra, acordado por teléfono');
    await acordada.getByRole('button',{name:'Guardar la pausa'}).click();
    await acordada.getByText(/Pausada hasta el .*: Paga cuando cobra, acordado por teléfono/).waitFor();

    // Total: sin feriados no se enciende; una línea mal escrita se señala; con la lista completa se enciende.
    await cambiarCuenta(page,origin,'agente1');
    await aviso.waitFor();
    const configurar=page.locator('[data-automatic-withdrawals]'),abrir=()=>configurar.getByText('Configurar la baja automática',{exact:true}).click();
    await abrir();
    const encender=configurar.locator('[data-automatic-switch=true]');
    await encender.getByText('Cargá las transferencias antes de la hora de la tarea diaria.').waitFor();
    await encender.getByRole('checkbox',{name:'Revisé la lista y confirmo 1 baja.'}).check();
    await foto('apagada');
    await encender.getByRole('button',{name:'Encender con 1 baja'}).click();
    await encender.getByRole('alert').getByText(new RegExp(`Primero cargá los feriados de ${anio}`)).waitFor();
    const feriados=configurar.locator('[data-holidays]');
    await feriados.getByLabel(/Feriados del año/).fill('Año Nuevo');
    await feriados.getByRole('checkbox').check();
    await feriados.getByRole('button',{name:'Guardar los feriados'}).click();
    await feriados.getByRole('alert').getByText(/Revisá esta línea: «Año Nuevo»/).waitFor();
    await feriados.getByLabel(/Feriados del año/).fill(`1/1/${anio} Año Nuevo\n25/12/${anio} Navidad\n`);
    await feriados.getByRole('button',{name:'Guardar los feriados'}).click();
    await aviso.getByRole('alert').waitFor({state:'detached'});
    assert.equal((await pool.query('select count(*)::int as n from feriados where anio=$1',[anio])).rows[0].n,2);
    await abrir();
    await encender.getByRole('checkbox').check();
    await encender.getByRole('button',{name:'Encender con 1 baja'}).click();
    await aviso.getByText('La baja automática está encendida.').waitFor();
    await aviso.getByRole('alert').getByText(/La tarea diaria no está corriendo todavía/).waitFor();

    // La cuenta admin puede lo mismo que Total: la apaga, la vuelve a encender y tiene a mano los feriados y la pausa.
    await cambiarCuenta(page,origin,'admin');
    await aviso.getByText('La baja automática está encendida.').waitFor();
    await abrir();
    await configurar.getByRole('button',{name:'Apagar la baja automática'}).click();
    await aviso.getByText(/La baja automática está apagada/).waitFor();
    await abrir();
    await feriados.getByRole('button',{name:'Guardar los feriados'}).waitFor();
    await impaga.getByText('Pausar la baja',{exact:true}).waitFor();
    await encender.getByRole('checkbox').check();
    await encender.getByRole('button',{name:'Encender con 1 baja'}).click();
    await aviso.getByText('La baja automática está encendida.').waitFor();
    assert.equal((await pool.query('select actor from configuracion_bajas_automaticas')).rows[0].actor,'admin');
    await cambiarCuenta(page,origin,'agente1');

    await page.reload();await impaga.waitFor();
    assert.equal(await estado(passengers['Impaga Ficticia']),'activo','encender y mirar no da bajas');

    // La tarea diaria, solo con su clave.
    assert.equal((await tarea({})).status(),403);
    const corrida=await tarea({Authorization:'Bearer '+clave});
    assert.deepEqual(await corrida.json(),{ok:true,estado:'completa',previstas:1,dadas:1,errores:0});
    assert.deepEqual([await estado(passengers['Impaga Ficticia']),await estado(passengers['Acordada Ficticia'])],['baja','activo']);
    await page.reload();
    await aviso.getByText(/Última corrida, el .*: completa. Bajas dadas: 1\./).waitFor();
    assert.equal(await impaga.count(),0);
    await abrir();await foto('encendida');

    // Freno: el límite baja a 1 y aparecen dos bajas; no da ninguna y Total ve el aviso.
    await acordada.getByText(/^Pausa hasta el/).click();
    await acordada.getByRole('button',{name:'Levantar la pausa'}).click();
    await acordada.getByText('Correspondería la baja',{exact:true}).waitFor();
    const {plan_pago_id,viaje_id,grupo_id,contrato_id}=(await pool.query('select * from pasajeros where id=$1',[passengers['Acordada Ficticia']])).rows[0];
    const {rows:[otra]}=await pool.query(`with persona as (insert into personas(nombre,apellido,numero_documento) values('Prueba','Segunda Ficticia','47980009') returning id)
      insert into pasajeros(persona_id,viaje_id,grupo_id,contrato_id,plan_pago_id,estado) select id,$1,$2,$3,$4,'activo' from persona returning id`,[viaje_id,grupo_id,contrato_id,plan_pago_id]);
    const terms=(await accounts.plans()).find(row=>row.id===plan_pago_id);
    await inscriptoEl(pool,`${anio-2}-02-05`,()=>accounts.confirm(otra.id,{planId:plan_pago_id,version:terms.version,planVersion:terms.planVersion},'admin'));
    await pool.query('update configuracion_bajas_automaticas set limite=1');
    assert.equal((await (await tarea({Authorization:'Bearer '+clave})).json()).estado,'frenada');
    await page.reload();
    await aviso.getByRole('alert').getByText(/frenada: había 2 para baja, más que el límite, y no se dio ninguna/).waitFor();
    await abrir();await foto('freno');
    await configurar.getByRole('button',{name:'Apagar la baja automática'}).click();
    await aviso.getByText(/La baja automática está apagada/).waitFor();

    // La baja dada queda con la liquidación pendiente y se carga después.
    await page.goto(origin+'/admin/#/admin/atencion?vista=pasajeros&id='+passengers['Impaga Ficticia']+'&seccion=cuenta');
    await page.getByText(/La liquidación está pendiente: se carga en Bajas/).waitFor();
    await page.goto(origin+'/admin/#/admin/atencion?vista=pasajeros&id='+passengers['Impaga Ficticia']+'&seccion=bajas');
    await page.getByText(/Sistema · Automática por mora/).first().waitFor();
    await page.getByText(/Liquidación pendiente: falta cargar la cláusula/).waitFor();
    await page.getByText('Dada por el sistema',{exact:true}).waitFor();
    await foto('liquidacion-pendiente');
    const draft=page.locator('[data-withdrawal-draft]');
    await draft.locator('[name=clausula]').fill('Cláusula ficticia de prueba.');
    for(const name of ['valorViaje','retencion','devolucion']) await draft.locator(`[name=${name}]`).fill(name==='valorViaje'?'300000':'0');
    await draft.getByRole('button',{name:'Guardar borrador'}).click();
    const approval=page.locator('[data-withdrawal-final="aprobar-liquidacion"]');
    await approval.locator('[name=autoridad]').fill('Dueño ficticio');
    await approval.getByRole('checkbox').check();
    await approval.getByRole('button').click();
    const execution=page.locator('[data-withdrawal-final="ejecutar"]');
    await execution.getByRole('checkbox').check();
    await execution.getByRole('button',{name:'Registrar la liquidación'}).click();
    await page.getByText('La liquidación no contempla una devolución.',{exact:true}).waitFor();
    assert.equal(await page.getByText(/Liquidación pendiente: falta cargar/).count(),0);
    assert.ok((await pool.query('select liquidacion_id from bajas_ejecutadas')).rows[0].liquidacion_id);

    // En el celular la lista y los formularios entran en el ancho.
    await page.setViewportSize({width:390,height:844});
    await page.goto(lista);await abrir();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    await foto('celular');
    assert.deepEqual(errors,[]);
    console.log('ok | Total enciende la baja automática, la tarea diaria la da una vez y la liquidación se carga después');
  } finally {
    await browser?.close();
    if(server.listening) await new Promise(resolve=>server.close(resolve));
    await pool.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
