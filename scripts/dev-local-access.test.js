const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

async function abrirLocal(...flags) {
  const child = spawn(process.execPath, ['scripts/dev-local.js', ...flags], {
    cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let salida = '';
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error('El servidor local no arrancó.')); }, 20000);
    child.stdout.on('data', (data) => {
      salida += data.toString();
      const match = salida.match(/Local listo: http:\/\/localhost:(\d+)/);
      if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`); }
    });
    child.stderr.on('data', () => {});
    child.once('exit', () => { clearTimeout(timer); reject(new Error('El servidor local terminó antes de arrancar.')); });
    child.once('error', reject);
  });
  return { base, close: () => new Promise(resolve => { child.once('exit', resolve); child.kill(); }) };
}

test('el acceso libre es optativo: el servidor local normal sigue pidiendo sesión', async () => {
  const local = await abrirLocal();
  try {
    const session = await fetch(local.base + '/api/admin/me');
    assert.equal(session.status, 200);
    assert.equal((await session.json()).authenticated, false);
    assert.equal((await fetch(local.base + '/api/google-sheets?sheet=COLEGIOS')).status, 401);
  } finally { await local.close(); }
});

test('modo local libre: entra sin clave, tolera cookies viejas y conserva la protección de origen', async () => {
  const local = await abrirLocal("--libre");
  try {
    const [me, colegios] = await Promise.all([
      fetch(local.base + '/api/admin/me'),
      fetch(local.base + '/api/google-sheets?sheet=COLEGIOS', { headers: { Cookie: 'eaa_admin_session=sesion-local-vieja' } })
    ]);
    assert.equal(me.status, 200);
    const usuario = await me.json();
    assert.equal(usuario.authenticated, true);
    assert.equal(usuario.role, 'admin');
    const direct = await fetch(local.base + '/admin/contratos/', {redirect:'manual'});
    assert.equal(direct.status,200);
    assert.equal(direct.headers.get('location'),null);
    assert.equal(colegios.status, 200);
    assert.equal((await colegios.json()).rows.length, 3);
    assert.equal((await (await fetch(local.base + '/api/admin/catalogo/multimedia')).json()).disponible, true);
    const financial = await (await fetch(local.base + '/api/admin/finanzas/cuentas')).json();
    assert.equal(financial.cuentas.length, 1);
    assert.equal(financial.cuentas[0].total_centavos, '120000');
    assert.equal(financial.cuentas[0].cuotas.length, 12);
    const contracts = await (await fetch(local.base + '/api/google-sheets?sheet=CONTRATOS')).json();
    const documents = await (await fetch(local.base + '/api/admin/documentos/contratos/' + contracts.rows[0].id)).json();
    assert.equal(documents.almacenamientoDisponible, true);
    const info = await (await fetch(local.base + '/api/admin/contratos/' + contracts.rows[0].id + '/informacion')).json();
    assert.deepEqual(info.requisitos, ['dni_frente']);
    assert.match(info.avisos[0].titulo, /ficticio/);
    const catalog = await (await fetch(local.base + '/api/public/paquetes')).json();
    assert.equal(catalog.paquetes.length, 1);
    assert.match(catalog.paquetes[0].titulo, /ficticio/);
    const bloqueado = await fetch(local.base + '/api/google-sheets', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://otro-sitio.invalid' },
      body: JSON.stringify({ sheet: 'COLEGIOS', rows: [] })
    });
    assert.equal(bloqueado.status, 403);
    assert.equal((await fetch(local.base + '/api/admin/logout', { method: 'POST', headers: { Origin: local.base } })).status, 200);
    assert.equal((await fetch(local.base + '/api/admin/me')).status, 200);
  } finally { await local.close(); }
});

test("la demo permite revisar Caja con el perfil y los permisos reales del módulo", async () => {
  const local = await abrirLocal("--perfil=caja", "--turismo-caja");
  try {
    const identity = await (await fetch(local.base + "/api/admin/me")).json();
    assert.equal(identity.authenticated, true);
    assert.equal(identity.role, "caja");
    const cash = await (await fetch(local.base + "/api/admin/caja")).json();
    assert.equal(cash.actual,null);
    assert.deepEqual(cash.historial[0].arqueo.diferencia,{ARS:"0",USD:"0"});
    const tourism = await (await fetch(local.base + "/api/admin/caja/turismo")).json();
    assert.equal(tourism.pagos.length,3);
    assert.equal(tourism.pagos.filter(row=>row.cliente_turismo===null).length,1);
    const search = await (await fetch(local.base + "/api/admin/caja/turismo?q=lopez")).json();
    assert.deepEqual(search.clientes,[{nombre:"Sofía López de prueba",cobros:1}]);
    assert.equal((await fetch(local.base + "/api/admin/estado-sistema")).status, 403);
    assert.equal((await fetch(local.base + "/api/admin/atencion/inicio")).status, 403);
  } finally { await local.close(); }
});

test("la demo de Ventas ofrece una reunión y una propuesta ficticias con el perfil vendedor", async () => {
  const local = await abrirLocal("--perfil=vendedor","--nucleo");
  try {
    const identity=await (await fetch(local.base+"/api/admin/me")).json();
    assert.equal(identity.role,"vendedor");
    const {rows}=await(await fetch(local.base+"/api/admin/comercial")).json();
    assert.equal(rows.length,1);
    assert.equal(rows[0].titulo,"Propuesta ficticia para sexto");
    const {reuniones,propuestas}=await(await fetch(local.base+"/api/admin/comercial/"+rows[0].id)).json();
    assert.equal(reuniones[0].estado,"programada");
    assert.equal(propuestas[0].revision,1);
    assert.equal((await fetch(local.base+"/api/admin/caja")).status,403);
  } finally { await local.close(); }
});

test("la demo de Atención incluye una aprobación incompleta recuperable cuando se solicita", async () => {
  const local=await abrirLocal("--libre","--aprobacion-parcial");
  try {
    const {rows}=await(await fetch(local.base+"/api/admin/atencion/fichas?estado=aprobacion_parcial")).json();
    assert.deepEqual(rows.map(row=>row.nombre),["Alicia"]);
    const detail=await(await fetch(local.base+"/api/admin/atencion/fichas/"+rows[0].id)).json();
    assert.ok(detail.ficha.pasajero_aprobacion_parcial);
    assert.equal(detail.plan.version,0);
    const sheets=local.base+"/api/google-sheets";
    const {rows:adhesions}=await(await fetch(sheets+"?sheet=FICHAS_ADHESION")).json();
    const ficha=adhesions.find(row=>row.id===rows[0].id);
    const saved=await fetch(sheets,{
      method:"POST",
      headers:{Origin:local.base,"Content-Type":"application/json"},
      body:JSON.stringify({sheet:"FICHAS_ADHESION",rows:[{...ficha,estado_revision:"aprobada"}],
        expectedVersions:{[ficha.id]:ficha._version}})
    });
    assert.equal(saved.status,200);
    const result=await saved.json();
    assert.equal(result.ok,true,JSON.stringify(result));
    const approved=await(await fetch(local.base+"/api/admin/atencion/fichas/"+ficha.id)).json();
    assert.equal(approved.ficha.estado_revision,"aprobada");
    assert.equal(approved.ficha.pasajero_id,detail.ficha.pasajero_aprobacion_parcial);
    const remaining=await(await fetch(local.base+"/api/admin/atencion/fichas?estado=aprobacion_parcial")).json();
    assert.deepEqual(remaining.rows,[]);
  } finally { await local.close(); }
});


test("la demo de Cartera vincula un cobro ficticio de Caja con la chequera", async () => {
  const local = await abrirLocal("--libre", "--cartera", "--turismo-caja");
  try {
    async function read(path) {
      const response = await fetch(local.base + path);
      assert.equal(response.status, 200);
      return response.json();
    }
    const portfolio = await read("/api/admin/finanzas/cartera?q=LOCAL-001");
    const [contract] = portfolio.filas;
    assert.equal(contract.sin_imputar, "2500");
    assert.equal(contract.pendiente_acreditar, "2500");
    assert.equal(contract.saldo, "117500");
    const list = await read("/api/admin/atencion/pasajeros?pendiente=imputacion&contrato=" + contract.id);
    assert.equal(list.contrato, "LOCAL-001");
    assert.equal(list.rows.length, 1);
    const passenger = await read("/api/admin/atencion/pasajeros/" + list.rows[0].id);
    assert.equal(passenger.cuenta.cuotas[0].pendiente_centavos, "10000");
    assert.equal(passenger.cuenta.sin_imputar_centavos, "2500");
    const ledger = await read("/api/admin/pagos");
    const payment = ledger.pagos.find(row => row.id === passenger.pagos[0].id);
    assert.equal(payment.caja_cerrada, true);
    const cash = await read("/api/admin/caja");
    assert.equal(cash.actual, null);
    assert.equal(cash.historial.length, 2);
    const closing = cash.historial.find(row => row.id === payment.caja_sesion_id);
    assert.deepEqual(closing.arqueo.diferencia, { ARS: "0" });
    const filters=new URLSearchParams({contrato:contract.id,unidad:'estudiantil',estado:'pendiente',
      cobradoDesde:portfolio.desde,cobradoHasta:portfolio.hasta});
    const pending=await read('/api/admin/caja/transferencias?'+filters);
    assert.equal(pending.contrato,'LOCAL-001');
    assert.deepEqual(pending.transferencias.map(row=>row.id),[payment.id]);
    const reconciled=await fetch(local.base+'/api/admin/caja/conciliar',{
      method:'POST',headers:{Origin:local.base,'Content-Type':'application/json'},
      body:JSON.stringify({pagoId:payment.id,cuenta:'Banco de prueba',referencia:'DEMO-CONCILIACION',
        moneda:'ARS',monto:'25',fechaAcreditacion:payment.fecha})
    });
    assert.equal(reconciled.status,200);
    assert.deepEqual((await read('/api/admin/caja/transferencias?'+filters)).transferencias,[]);
    const [updated]=(await read('/api/admin/finanzas/cartera?q=LOCAL-001')).filas;
    assert.equal(updated.pendiente_acreditar,'0');
    assert.equal(updated.cobrado,contract.cobrado);
    assert.equal(updated.saldo,contract.saldo);
  } finally { await local.close(); }
});
