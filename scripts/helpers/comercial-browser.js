const assert = require('node:assert/strict');

async function exerciseCommercial({pool, origin, browser, sellerPassword, adminPassword}) {
  const errors = [];

  async function openSession(username, password) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const login = await context.request.post(origin + '/api/admin/login', {
      headers: { Origin: origin }, data: { username, password }
    });
    assert.equal(login.status(), 200);
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    return page;
  }

  const seller = await openSession('agente3', sellerPassword);
  await seller.goto(origin + '/admin/#/admin/comercial');
  await seller.getByText('Nueva oportunidad', { exact: true }).click();
  await seller.locator('[data-school-search] input').fill('Colegio ficticio');
  await seller.getByRole('button', { name: 'Buscar en el padrón' }).click();
  const create = seller.locator('[data-create]');
  await create.locator('[name=colegioId]').selectOption({ label: 'Colegio ficticio Villa Carlos Paz' });
  await create.locator('[name=titulo]').fill('Oportunidad ficticia de sexto');
  await create.locator('[name=detalle]').fill('Primer contacto ficticio con el colegio.');
  await create.getByRole('button', { name: 'Crear oportunidad' }).click();
  await seller.getByRole('heading', { name: 'Oportunidad ficticia de sexto' }).waitFor();
  const opportunityUrl = seller.url();
  const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const meeting = seller.locator('[data-meeting=""]');
  await meeting.locator('[name=fechaHora]').fill(day + 'T09:00');
  await meeting.locator('[name=lugar]').fill('Reunión en el colegio ficticio');
  await meeting.locator('[name=detalle]').fill('Presentación del viaje al colegio.');
  await meeting.getByRole('button', { name: 'Guardar reunión' }).click();
  await seller.locator('summary').filter({hasText:'Reunión en el colegio ficticio'}).waitFor();
  await pool.query("update reuniones_comerciales set fecha_hora=now()-interval '1 day' where lugar='Reunión en el colegio ficticio'");
  await seller.goto(origin+'/admin/#/admin/comercial?vista=reuniones');
  const pendingMeetings=seller.getByRole('region',{name:'Reuniones sin resultado'});
  await pendingMeetings.getByRole('link',{name:/Oportunidad ficticia de sexto/}).click();
  await seller.locator('summary').filter({ hasText: 'Reunión en el colegio ficticio' }).click();
  const updateMeeting = seller.locator('[data-meeting]:not([data-meeting=""])');
  await updateMeeting.locator('[name=detalle]').fill('Reunión ficticia realizada.');
  await updateMeeting.getByRole('button', { name: 'Guardar reunión' }).click();
  await seller.locator('summary').filter({ hasText: /colegio ficticio.*Realizada/i }).waitFor();
  await seller.goto(origin+'/admin/#/admin/comercial?vista=reuniones');
  await seller.getByText('No hay reuniones programadas.',{exact:true}).waitFor();
  assert.equal(await pendingMeetings.count(),0);
  await seller.goto(opportunityUrl);
  await seller.getByRole('heading',{name:'Oportunidad ficticia de sexto'}).waitFor();
  console.log('ok | Ventas detecta una reunión vencida y la retira de avisos al registrar el resultado');

  await seller.getByText('Preparar propuesta', { exact: true }).click();
  const proposal = seller.locator('[data-proposal]');
  await proposal.locator('[name=vigenteHasta]').fill(day);
  await proposal.locator('[name=alcance]').fill('Viaje ficticio a Villa Carlos Paz.');
  const proposedTerms='Condiciones comerciales ficticias.';
  await proposal.getByLabel('Precio por pasajero (ARS)').fill('1500000');
  await proposal.locator('[name=condiciones]').fill(proposedTerms);
  const proposalPath=url=>url.pathname.endsWith('/propuestas');
  const dropConfirmation=async route=>{
    if(route.request().method()!=='POST') return route.continue();
    assert.equal((await route.fetch()).status(),201);
    await route.abort();
  };
  await seller.route(proposalPath,dropConfirmation);
  await proposal.getByRole('button', { name: 'Guardar versión' }).click();
  await proposal.getByRole('alert').getByText(/No recibimos la confirmación/).waitFor();
  assert.equal(await proposal.locator('[name=alcance]').inputValue(),'Viaje ficticio a Villa Carlos Paz.');
  assert.equal(await proposal.locator('[name=condiciones]').inputValue(),proposedTerms);
  assert.equal(await proposal.getByLabel('Precio por pasajero (ARS)').inputValue(),'1500000');
  await seller.unroute(proposalPath,dropConfirmation);
  await proposal.getByRole('button', { name: 'Guardar versión' }).click();
  await seller.locator('[data-commercial-print]').getByText(/Pendiente de autorización/).waitFor();
  assert.equal(await seller.getByRole('button', { name: 'Imprimir propuesta' }).count(), 0);
  const firstProposalUrl = seller.url();
  assert.deepEqual((await pool.query('select condiciones,creada_por,precio_pasajero_centavos::text from propuestas_comerciales')).rows,
    [{condiciones:proposedTerms,creada_por:'agente3',precio_pasajero_centavos:'150000000'}]);

  await seller.getByRole('link',{name:'Volver a la oportunidad'}).click();
  await seller.getByText('Preparar nueva versión',{exact:true}).click();
  assert.equal(await proposal.getByLabel('Precio por pasajero (ARS)').inputValue(),'1500000,00');
  await proposal.getByLabel('Precio por pasajero (ARS)').fill('1488000,25');
  await proposal.getByRole('button',{name:'Guardar versión'}).click();
  await seller.locator('[data-commercial-print]').getByText(/Versión 2/).waitFor();
  const proposalUrl=seller.url();

  const admin = await openSession('admin', adminPassword);
  await admin.goto(opportunityUrl);
  await admin.locator('[data-proposal-approval] input').check();
  const authorized = admin.waitForResponse(response => response.url().endsWith('/autorizar'));
  await admin.getByRole('button', { name: 'Autorizar propuesta' }).click();
  const approval = await authorized;
  assert.equal(approval.status(), 201, await approval.text());
  await admin.locator('.at-section p').filter({ hasText: /Autorizada/ }).waitFor();
  await seller.reload();
  await seller.getByRole('button', { name: 'Imprimir propuesta' }).waitFor();
  await seller.locator('[data-commercial-print]').getByText(proposedTerms,{exact:true}).waitFor();
  await seller.getByText('Precio por pasajero · ARS 1.488.000,25',{exact:true}).waitFor();
  console.log('ok | Administración autoriza la propuesta y Ventas puede imprimirla');

  await seller.getByRole('link', { name: 'Volver a la oportunidad' }).click();
  const proposalHistory=seller.locator('[data-commercial-proposals]');
  await proposalHistory.locator('p').filter({hasText:/Versión 1[\s\S]*ARS 1\.500\.000,00/}).waitFor();
  await proposalHistory.locator('p').filter({hasText:/Versión 2[\s\S]*ARS 1\.488\.000,25/}).waitFor();
  await seller.goto(firstProposalUrl);
  await seller.getByText('Precio por pasajero · ARS 1.500.000,00',{exact:true}).waitFor();
  await seller.getByRole('link',{name:'Volver a la oportunidad'}).click();
  const activity = seller.locator('[data-activity]');
  await activity.locator('[name=tipo]').selectOption('ganada');
  await activity.locator('[name=contratoId]').selectOption({ label: await activity.locator('[name=contratoId] option').filter({ hasText: '66727' }).textContent() });
  await activity.locator('[name=detalle]').fill('Cierre ficticio con contrato grupal.');
  await activity.getByRole('button', { name: 'Guardar actividad' }).click();
  await seller.getByText(/Vinculada al contrato/).waitFor();
  const proposalId = new URLSearchParams(new URL(proposalUrl).hash.split('?')[1]).get('propuesta');
  const { rows: [stored] } = await pool.query('select estado, propuesta_cierre_id from oportunidades_estudiantiles');
  assert.deepEqual(stored, { estado: 'ganada', propuesta_cierre_id: proposalId });
  await seller.reload();
  await seller.getByText('Primer contacto ficticio con el colegio.',{exact:true}).waitFor();
  await seller.getByText('Cierre ficticio con contrato grupal.',{exact:true}).waitFor();
  const history=(await pool.query(`select tipo,actor from actividades_comerciales
    where oportunidad_id=(select id from oportunidades_estudiantiles) order by creado_en,id`)).rows;
  assert.equal(history.at(-1).tipo,'ganada');
  assert.ok(history.some(row=>row.tipo==='reunion'&&row.actor==='agente3'));
  await seller.goto(origin + '/admin/#/admin/comercial?vista=reportes');
  await seller.getByRole('link', { name: '66727' }).waitFor();
  const schoolFilter=seller.getByLabel('Colegio exacto');
  const selectedSchool=await schoolFilter.locator('option').last().getAttribute('value');
  assert.ok(selectedSchool);
  await schoolFilter.selectOption(selectedSchool);
  await seller.locator('[name=temporada]').fill('2099');
  await seller.getByRole('button',{name:'Filtrar',exact:true}).click();
  await seller.getByRole('link',{name:'66727'}).waitFor({state:'hidden'});
  await seller.locator('[name=temporada]').fill('2027');
  await seller.getByRole('button',{name:'Filtrar',exact:true}).click();
  await seller.getByRole('link',{name:'66727'}).waitFor();
  assert.equal(await schoolFilter.inputValue(),selectedSchool);
  const downloadReady=seller.waitForEvent('download');
  await seller.getByRole('button',{name:'Exportar contratos filtrados',exact:true}).click();
  const download=await downloadReady;
  const csv=require('node:fs').readFileSync(await download.path(),'utf8');
  assert.match(csv,/"66727";"[^"]+";"agente3";"2027"/);
  assert.equal(csv.split('\r\n').length,2);
  assert.match(seller.url(),/colegio=/);
  await admin.goto(origin+'/admin/#/admin/comercial');
  await admin.getByRole('link',{name:'Contactos de colegios'}).click();
  const directory=admin.locator('[data-business-directory]');
  await directory.getByRole('button',{name:'Crear contacto'}).click();
  const contact=directory.locator('[data-directory-form]');
  await contact.getByLabel('Colegio').selectOption(selectedSchool);
  await contact.getByLabel('Nombre del referente').fill('Referente escolar ficticio');
  await contact.getByLabel('Cargo').fill('Secretaría');
  await contact.getByLabel('Teléfono').fill('3794000042');
  await contact.getByRole('button',{name:'Guardar',exact:true}).click();
  await directory.getByText('Cambios guardados.',{exact:true}).waitFor();
  await directory.getByRole('button',{name:'Editar Referente escolar ficticio'}).click();
  await contact.getByLabel('Correo').fill('referente@example.com');
  await contact.getByRole('button',{name:'Guardar',exact:true}).click();
  await directory.getByText('referente@example.com',{exact:true}).waitFor();

  const {rows:[otherSchool]}=await pool.query("insert into colegios(nombre) values ('Otro colegio de contactos ficticio') returning id");
  await pool.query(`insert into contactos_colegios(id,colegio_id,nombre,email,estado)
    values(gen_random_uuid(),$1,'Referente de otra cartera','otro@example.com','activo')`,[otherSchool.id]);
  await seller.goto(origin+'/admin/#/admin/comercial?vista=contactos');
  const sellerDirectory=seller.locator('[data-business-directory]');
  await sellerDirectory.getByText('Referente escolar ficticio',{exact:true}).waitFor();
  assert.equal(await sellerDirectory.getByText('Referente de otra cartera',{exact:true}).count(),0);
  assert.equal(await sellerDirectory.getByRole('button',{name:/Crear|Editar/}).count(),0);
  const refused=await seller.context().request.post(origin+'/api/admin/comercial/contactos',{headers:{Origin:origin},data:{}});
  assert.equal(refused.status(),403);
  console.log('ok | Comercial consulta los referentes del colegio dentro de la cartera asignada');
  await admin.goto(origin+'/admin/#/admin/comercial');
  await admin.getByText('Nueva oportunidad',{exact:true}).click();
  await admin.locator('[data-school-search] input').fill('Otro colegio de contactos');
  await admin.getByRole('button',{name:'Buscar en el padrón'}).click();
  const assignment=admin.locator('[data-create]');
  await assignment.getByLabel('Colegio').selectOption(otherSchool.id);
  await assignment.getByLabel('Vendedor').selectOption('admin');
  await assignment.getByLabel('Título').fill('Oportunidad ficticia para reasignar');
  await assignment.getByLabel('Primer contacto').fill('Prueba de cambio de cartera.');
  await assignment.getByRole('button',{name:'Crear oportunidad'}).click();
  const title=admin.getByRole('heading',{name:'Oportunidad ficticia para reasignar'});
  await title.waitFor();
  const reassignmentUrl=admin.url();
  const transfer=admin.locator('[data-activity]');
  await transfer.locator('[name=tipo]').selectOption('asignacion');
  await transfer.getByLabel('Vendedor').selectOption('agente3');
  await transfer.locator('[name=detalle]').fill('Cambio de cartera autorizado.');
  await transfer.getByRole('button',{name:'Guardar actividad'}).click();
  await admin.getByText('Cambio de cartera autorizado.',{exact:true}).waitFor();
  await seller.goto(reassignmentUrl);
  await seller.getByRole('heading',{name:'Oportunidad ficticia para reasignar'}).waitFor();
  assert.equal(await seller.locator('[data-activity] option[value=asignacion]').count(),0);

  await admin.goto(origin+'/admin/#/admin/comercial?vista=reportes&seccion=vendedores');
  await admin.getByRole('heading',{name:'Vendedores',exact:true}).waitFor();
  await admin.locator('form.at-search select[name=vendedor]').selectOption('agente3');
  await admin.getByRole('button',{name:'Filtrar',exact:true}).click();
  await admin.waitForURL(/seccion=vendedores.*vendedor=agente3/);
  const conversions=admin.getByRole('region',{name:'Conversión por vendedor'});
  await conversions.getByRole('row',{name:/agente3 2 1 1 0/}).waitFor();
  console.log('ok | Administración reasigna una oportunidad y el reporte refleja la cartera actualizada');
  assert.deepEqual(errors, []);
  console.log('ok | El cierre conserva el vínculo entre contrato y propuesta y aparece en reportes');
}

module.exports = { exerciseCommercial };
