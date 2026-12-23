// Servidor local para ver la web con una base en memoria (PGlite) y datos de
// prueba. No toca Supabase ni necesita DATABASE_URL. Exportá un paquete local
// para conservar la base y sus documentos compatibles antes de cerrar.
// Uso: npm run dev; npm run dev -- --libre para entrar directo al admin.
// El acceso libre solo existe en este servidor de prueba, enlazado a 127.0.0.1.
require("./helpers/sin-secretos");
process.env.NODE_ENV = "test"; // habilita db.__test.setPool y evita el auto-listen de server.js
process.env.DATABASE_URL = "postgresql://nadie:nadie@127.0.0.1:1/nada"; // nunca se usa: el pool es PGlite
process.env.EAA_POSTGRES_MIGRATION_ENABLED = "true";
process.env.EAA_ADMIN_PASSWORD = "TestAdmin-123456"; // nunca usar ni imprimir una contraseña real exportada
// El limpiador cargado arriba quita los proveedores y las cuentas del entorno.
const PORT = process.env.PORT === "0" ? 0 : Number(process.env.PORT) || 3057;
const profileFlag = process.argv.find(arg => arg.startsWith("--perfil="));
const perfil = profileFlag ? profileFlag.slice("--perfil=".length)
  : process.argv.includes("--atencion") ? "atencion"
  : process.argv.includes("--libre") ? "admin" : null;
const perfiles = {admin:null,atencion:"EAA_ATENCION_USERS",caja:"EAA_CAJA_USERS",
  vendedor:"EAA_VENTAS_USERS",operaciones:"EAA_OPERACIONES_USERS",agencia:null,
  // Perfiles de puesto: se asignan a agente1 en la base en memoria, como desde el panel.
  total:null,tesoreria:null,administracion:null};
if (perfil !== null && !Object.hasOwn(perfiles, perfil)) {
  console.error("Perfil local inválido. Elegí admin, atencion, caja, vendedor, operaciones, agencia, total, tesoreria o administracion.");
  process.exit(1);
}
const accesoLibre = perfil !== null;
const usuarioLocal = perfil && perfil !== "admin" ? "agente1" : "admin";
if (usuarioLocal === "agente1") {
  const roleSetting = perfiles[perfil];
  if (roleSetting) process.env[roleSetting] = usuarioLocal;
  process.env.EAA_AGENTE1_PASSWORD = "Prueba-local-atencion-123";
}
process.env.PORT = String(PORT);

const { randomUUID } = require("node:crypto");
const db = require("../lib/db");
const { crearPoolLocal } = require("./helpers/pglite-pool");
const localBundle = require("./helpers/local-bundle");
const restoreFlags=process.argv.flatMap((value,index)=>value==='--restaurar-paquete'?[index]:[]);
const restorePath=restoreFlags.length===1?process.argv[restoreFlags[0]+1]:null;
if(process.argv.some(value=>value.startsWith('--restaurar-paquete='))||restoreFlags.length>1||(restoreFlags.length&&(!restorePath||restorePath.startsWith('--')))||
  (restorePath&&['--nucleo','--mora','--cartera','--aprobacion-parcial','--turismo-caja'].some(flag=>process.argv.includes(flag)))) {
  console.error('Para restaurar, usá --restaurar-paquete archivo.eaa-local.gz sin opciones de sembrado.');
  process.exit(1);
}
function readLocalBundle(file) {
  const fs=require('node:fs'),descriptor=fs.openSync(file,'r');
  try {
    const stat=fs.fstatSync(descriptor);
    if(!stat.isFile()||stat.size<1||stat.size>localBundle.limits.comprimido) throw Error('Copia inválida');
    const bytes=Buffer.alloc(stat.size);let offset=0;
    while(offset<bytes.length) {const read=fs.readSync(descriptor,bytes,offset,bytes.length-offset,null);if(!read)throw Error('Copia incompleta');offset+=read;}
    if(fs.readSync(descriptor,Buffer.alloc(1),0,1,null)!==0)throw Error('La copia cambió');
    return bytes;
  } finally {fs.closeSync(descriptor);}
}

async function sembrar(pool) {
  const colegios = [
    ["Escuela Normal N° 1", "Corrientes", "Goya"],
    ["Colegio San José", "Corrientes", "Corrientes"],
    ["Instituto Misiones", "Misiones", "Posadas"]
  ];
  const ids = [];
  for (const [nombre, provincia, localidad] of colegios) {
    const r = await pool.query("insert into colegios (nombre, provincia, localidad) values ($1,$2,$3) returning id", [nombre, provincia, localidad]);
    ids.push(r.rows[0].id);
  }
  const viaje = (await pool.query(
    "insert into viajes (legacy_id, categoria, nivel, destino, titulo, anio, estado) values ('viaje-local','estudiantil','Secundaria','Bariloche 2027','Bariloche 2027',2027,'activo') returning id"
  )).rows[0].id;
  const grupo = (await pool.query(
    "insert into grupos (legacy_id, viaje_id, colegio_id, curso, division, pasajeros_esperados) values ('grupo-local',$1,$2,'5°','B',30) returning id", [viaje, ids[0]]
  )).rows[0].id;
  const contrato = (await pool.query(
    "insert into contratos (legacy_id, codigo_contrato, viaje_id, grupo_id, estado) values ('contrato-local','LOCAL-001',$1,$2,'activo') returning id", [viaje, grupo]
  )).rows[0].id;
  await pool.query(
    "insert into planes_pago (contrato_id, nombre, cuotas, descripcion, orden) values ($1,'Contado',1,'Pago único',1), ($1,'12 cuotas',12,'Cuotas mensuales',2)", [contrato]
  );
  const plan = (await pool.query("select id from planes_pago where contrato_id=$1 and cuotas=12", [contrato])).rows[0].id;
  const seeded = await db.savePasajerosAdmin([{
    id: "pasajero-local", grupo_id: "grupo-local", contrato_id: "contrato-local",
    nombre: "María de prueba", apellido: "Ángel Azul", dni: "45999001", nacimiento: "2009-05-14",
    responsable_nombre: "Ana de prueba", responsable_apellido: "Ángel Azul", responsable_dni: "30999001",
    responsable_telefono: "3794000000", responsable_email: "familia-prueba@example.com", vinculo: "Madre", plan_pago_id: plan,
    estado: "Activo", observaciones: "Datos ficticios del entorno local."
  }]);
  if (seeded.failed.length) throw new Error("No se pudo preparar el pasajero ficticio local.");
  // Condiciones exclusivamente ficticias y explícitas para revisar el cronograma.
  const accounts = require("../lib/student-accounts");
  const current = (await accounts.plans()).find(row => row.id === plan);
  const configured = await accounts.configure(plan, {
    version: current.version, planVersion: current.planVersion, moneda: "ARS", total: "1200",
    condiciones: "CONDICIONES FICTICIAS para pruebas locales. No constituyen una oferta comercial.",
    cuotas: Array.from({ length: 12 }, (_, i) => ({
      concepto: `Cuota ficticia ${i + 1}`, vencimiento: `2027-${String(i + 1).padStart(2, "0")}-10`, monto: "100"
    }))
  }, "admin");
  const pax = (await pool.query("select id from pasajeros where contrato_id=$1", [contrato])).rows[0].id;
  await accounts.confirm(pax, { planId: plan, version: configured.version, planVersion: configured.planVersion }, "admin");
  if (process.argv.includes("--cartera")) {
    const cash = require("../lib/cash-register");
    const ledger = require("../lib/payments-ledger");
    const { todayInCordoba } = require("../lib/student-delinquency");
    // Turno ficticio de ayer: hay un solo turno por día y --turismo-caja abre el de hoy.
    const { rows: [shift] } = await pool.query(`insert into caja_sesiones(id,abierta_en,abierta_por,inicial)
      values($1,now()-interval '1 day','admin','{"ARS":"0"}') returning id`, [randomUUID()]);
    await ledger.create({
      id: randomUUID(), pasajeroId: pax, fecha: todayInCordoba(), cajaSesionId: shift.id,
      monto: "25", medio: "transferencia", concepto: "Cobro ficticio pendiente de imputar"
    }, "admin", false, true);
    await cash.close({ sesionId: shift.id, contado: { ARS: "0" } }, "admin");
  }
  // Una ficha pendiente ficticia permite recorrer revisión y aprobación sin servicios externos.
  const contractCode=(await pool.query('select inscripcion_codigo from contratos where id=$1',[contrato])).rows[0].inscripcion_codigo;
  const pending={...require('./helpers/ficha-ficticia')({colegioId:ids[0],planPagoId:plan,documento:'45999002'}),division:'B',inscripcionCodigo:contractCode};
  await db.insertFichaPublica(pending,await db.contextoInscripcion({codigo:contractCode}));
  if (process.argv.includes("--aprobacion-parcial")) {
    const {rows:[legacyPlan]}=await pool.query("select id from planes_pago where contrato_id=$1 and cuotas=1",[contrato]);
    const partial=await db.insertFichaPublica({
      ...pending,planPagoId:legacyPlan.id,pasajeroNombre:"Alicia",pasajeroApellido:"Prueba de recuperación",
      pasajeroNumeroDocumento:"45999003"
    },await db.contextoInscripcion({codigo:contractCode}));
    const passenger=await db.savePasajerosAdmin([{
      id:"pasajero-parcial-local",grupo_id:"grupo-local",contrato_id:"contrato-local",
      nombre:"Alicia",apellido:"Prueba de recuperación",dni:"45999003",
      nacimiento:pending.pasajeroNacimiento,plan_pago_id:legacyPlan.id,estado:"Activo"
    }]);
    if (passenger.failed.length) throw new Error("No se pudo preparar la aprobación parcial ficticia.");
    // Hoy no se crea un pasajero desde una ficha sin precio: la marca reproduce un caso anterior.
    await pool.query("update pasajeros set observaciones=$1 where persona_id=(select id from personas where numero_documento='45999003')",
      [`Creado desde ficha de adhesión ${partial.id}.`]);
    const review=await db.updateFichasAdmin([{id:partial.id,estado_revision:"revisada"}],"admin");
    if (review.failed.length) throw new Error("No se pudo dejar la ficha ficticia en revisión.");
  }
  const promotion = (await pool.query("insert into promociones(colegio_id,nivel,anio_egreso,nombre) values($1,'Secundaria',2027,'Promoción ficticia 2027') returning id", [ids[0]])).rows[0].id;
  await pool.query("update grupos set promocion_id=$1 where id=$2", [promotion, grupo]);
  const departure = (await pool.query("insert into contingentes(viaje_id,nombre,fecha_salida,fecha_regreso) values($1,'Salida ficticia de noviembre','2027-11-10','2027-11-17') returning id", [viaje])).rows[0].id;
  await pool.query("insert into contingente_grupos(contingente_id,grupo_id,viaje_id) values($1,$2,$3)", [departure, grupo, viaje]);
  await pool.query("update pasajeros set contingente_id=$1 where id=$2", [departure, pax]);
  await require("../lib/contract-information").save(contrato, {
    revision: 0, requisitos: ["dni_frente"], avisos: [{
      id: require("node:crypto").randomUUID(), titulo: "Aviso ficticio para recorrer el portal",
      texto: "Entorno local de prueba. Los requisitos y las condiciones que ves acá son ficticios; no se envían documentos ni datos a servicios reales.", publicado: true
    }]
  }, "admin");
  // Registro de contratos ficticio: la fila del contrato del panel con precios y tres históricas.
  const registry = require("../lib/contract-registry");
  const fila = datos => ({
    id: randomUUID(), revision: 0, contratoId: null, numero: "", anio: null, colegio: "", destino: "", mes: null,
    mesTexto: "", localidad: "", vendedor: "", observaciones: "", escaneado: false, ...datos
  });
  const enlazada = fila({contratoId: contrato, mes: 11, mesTexto: "NOV", localidad: "Goya", vendedor: "Vendedora de prueba"});
  await registry.save(enlazada, "admin");
  await registry.savePrices(enlazada.id, {
    revision: 0, precio: "1200000", precioFecha: "2026-03-02", contado: "1050000", contadoHasta: "2026-12-31",
    tramos: [{desde: "2026-03-01", monto: "900000"}, {desde: "2026-08-01", monto: "1000000"}, {desde: "2027-03-01", monto: "1150000"}]
  }, "admin");
  for (const datos of [
    {numero: "999928", anio: 2028, colegio: "Colegio Inventado del Litoral", destino: "Bariloche 7D 5N", mes: 9, mesTexto: "SEP/OCT", localidad: "Villa Inventada", vendedor: "Vendedor de prueba"},
    {numero: "999926", anio: 2026, colegio: "Instituto de Ejemplo", destino: "Carlos Paz 5D 3N", mes: 10, mesTexto: "OCT", localidad: "Pueblo Ficticio", escaneado: true},
    {numero: "", anio: 2018, colegio: "Escuela Imaginaria N° 99", destino: "", mesTexto: "a confirmar", observaciones: "Fila histórica ficticia."}
  ]) await registry.save(fila(datos), "admin");
  const catalog = await db.saveTurismoAdmin([{
    id: "catalogo-local", slug: "iguazu-prueba-local", destino: "Iguazú", titulo: "Iguazú — paquete ficticio",
    estado: "activo", moneda: "Consultar", duracion: "3 noches / 4 días", categorias: "Nacionales",
    descripcion_corta: "Paquete ficticio para revisar el catálogo local. No es una oferta comercial.",
    alojamiento: "Alojamiento ficticio para pruebas", transporte: "Transporte ficticio", regimen_comidas: "A confirmar",
    disponibilidad: "a_confirmar", fotos: JSON.stringify([{url:"assets/img/turismo/hero/cataratas-iguazu.webp",alt:"Cataratas del Iguazú",principal:true}])
  }], [], "admin");
  if(catalog.failed.length)throw new Error("No se pudo preparar el catálogo ficticio local.");
  if (process.argv.includes("--turismo-caja")) {
    const {rows:[packageDemo]} = await pool.query("select id from viajes where legacy_id='catalogo-local'");
    const cash = require("../lib/cash-register");
    const ledger = require("../lib/payments-ledger");
    const shift = await cash.open({id:randomUUID(),inicial:{ARS:"0"}},"admin");
    const common = {
      fecha:new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Cordoba"}).format(new Date()),
      cajaSesionId:shift.id
    };
    await ledger.create({
      ...common,id:randomUUID(),paqueteId:packageDemo.id,cliente:"Sofía López de prueba",
      tipo:"sena",monto:"15000",medio:"efectivo"
    },"admin",true);
    await ledger.create({
      ...common,id:randomUUID(),paqueteId:packageDemo.id,cliente:"Mateo Díaz de prueba",
      tipo:"total",monto:"42000",medio:"qr"
    },"admin",true);
    await ledger.create({
      ...common,id:randomUUID(),paquete:"Escapada anotada en mostrador (ficticia)",
      tipo:"sena",monto:"10",medio:"efectivo",moneda:"USD",cotizacion:"1000",cotizacionConfirmada:true
    },"admin",true);
    await cash.close({sesionId:shift.id,contado:{ARS:"15000",USD:"10"}},"admin");
  }

}

(async () => {
  let restored;
  if(restorePath) {
    try {
      restored=await localBundle.restoreLocalBundle(readLocalBundle(restorePath));
      await require('./helpers/local-schema').assertLocalSchema(restored.pool);
    } catch {
      if(restored) await restored.pool.close().catch(()=>{});
      console.error('No pudimos abrir ese paquete local o su esquema no es compatible. Se conservó el archivo; no se migró ni se sembró.');
      process.exitCode=1;return;
    }
  }
  const pool = restored?.pool||await crearPoolLocal();
  db.__test.setPool(pool);
  const localBundleStorage=restored?.storage||localBundle.createMemoryStorage();
  require("../lib/documents").__test.setStorage(localBundleStorage.forBucket('documentos'));
  require("../lib/catalog-media").__test.setStorage(localBundleStorage.forBucket('catalogo'));
  if(!restored) await sembrar(pool);
  if (["total","tesoreria","administracion"].includes(perfil)) {
    await pool.query("update admin_usuarios set perfil_asignado=$1 where username='agente1'", [perfil]);
  }
  if (!restored&&process.argv.includes("--nucleo")) {
    await require("./helpers/demo-estudiantil").seedStudentDemo(pool, {
      withDeparture:true, withDelinquency:process.argv.includes("--mora")
    });
    if (perfil === "vendedor") {
      const commercial = require("../lib/student-commercial");
      const {rows:[grupo]} = await pool.query("select colegio_id from grupos where legacy_id='demo-vcp-grupo'");
      const session = {user:usuarioLocal, role:perfil};
      const opportunity = await commercial.create({
        id:randomUUID(), colegioId:grupo.colegio_id, titulo:"Propuesta ficticia para sexto",
        detalle:"El colegio consultó presencialmente por un viaje de egresados."
      },session,[usuarioLocal]);
      const day = new Date(Date.now()+7*86400000).toISOString().slice(0,10);
      await commercial.recordMeeting(opportunity.id,null,{
        id:randomUUID(), fechaHora:day+"T10:00", lugar:"Oficina de prueba",
        detalle:"Revisar destinos, fechas y alcance con el colegio."
      },session);
      await commercial.saveProposal(opportunity.id,{
        id:randomUUID(), revision:0, titulo:"Villa Carlos Paz · Propuesta ficticia",
        alcance:"Viaje estudiantil con alojamiento y excursiones de prueba.",
        condiciones:"Borrador ficticio pendiente de aprobación.",
        vigenteHasta:day
      },session);
    }
  }
  const server = require("../server").createAppServer({localBundleStorage});
  if (accesoLibre) {
    // La autenticación normal del servidor se conserva. Solo este adaptador
    // local añade una sesión ficticia a los pedidos; nada se envía al navegador.
    const handlers = server.listeners("request");
    server.removeAllListeners("request");
    let cookieLocal = "";
    let cookieValidaHasta = 0;
    let ingresoPendiente = null;
    const ingresarLocal = () => {
      if (!ingresoPendiente) {
        const base = `http://127.0.0.1:${server.address().port}`;
        ingresoPendiente = fetch(`${base}/api/admin/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: base },
          body: JSON.stringify({ username: usuarioLocal, password: usuarioLocal === "agente1" ? process.env.EAA_AGENTE1_PASSWORD : process.env.EAA_ADMIN_PASSWORD })
        }).then(async (response) => {
          await response.arrayBuffer();
          if (!response.ok) throw new Error("No se pudo iniciar la sesión local de prueba.");
          cookieLocal = (response.headers.get("set-cookie") || "").split(";")[0];
          if (!cookieLocal) throw new Error("La sesión local de prueba no está disponible.");
          cookieValidaHasta = Date.now() + 7 * 60 * 60 * 1000;
        }).finally(() => { ingresoPendiente = null; });
      }
      return ingresoPendiente;
    };
    server.on("request", async (req, res) => {
      const pathname = new URL(req.url, "http://127.0.0.1").pathname;
      try {
        const entradaAdmin = /^\/admin(?:\/|$)/.test(pathname) || /^\/admin-turismo(?:\/|$)/.test(pathname);
        if ((entradaAdmin || pathname.startsWith("/api/")) && pathname !== "/api/admin/login") {
          if (!cookieLocal || Date.now() >= cookieValidaHasta) await ingresarLocal();
          if (pathname === "/api/admin/logout") res.once("finish", () => { cookieLocal = ""; });
          const nombreCookie = cookieLocal.split("=")[0];
          const otras = String(req.headers.cookie || "").split(";").map((part) => part.trim())
            .filter((part) => part && !part.startsWith(`${nombreCookie}=`));
          req.headers.cookie = [cookieLocal, ...otras].join("; ");
        }
        for (const handler of handlers) await handler.call(server, req, res);
      } catch (_) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "No se pudo abrir la sesión local. Reiniciá npm run dev." }));
      }
    });
  }
  function listenError(error) {
    if (error.code === "EADDRINUSE") {
      console.error(`El puerto local ${PORT} está ocupado. Repetí el comando con PORT=0 para elegir uno libre.`);
    } else {
      console.error(`No se pudo abrir la demo local (${error.code || "error de servidor"}).`);
    }
    process.exitCode = 1;
    void pool.close();
  }
  server.once("error", listenError);
  server.listen(PORT, "127.0.0.1", () => {
    server.off("error", listenError);
    console.log(`Local listo: http://localhost:${server.address().port}`);
    console.log(accesoLibre ? `Acceso local con perfil ${perfil} y datos ficticios.` : "Acceso con la cuenta local de prueba.");
    if (process.argv.includes("--aprobacion-parcial")) {
      console.log("Atención: abrí Aprobaciones incompletas y buscá a Alicia para completar la ficha.");
    }
    console.log(restored?'Paquete local restaurado con sus documentos y firmas compatibles. Sin sembrar ni migrar; sin servicios reales.':"Datos de prueba: 3 colegios, Bariloche 2027, 5° B de Escuela Normal N° 1 con contrato LOCAL-001 y 2 planes. Un pasajero ficticio con promoción, salida y cuenta de 12 cuotas de $100. Archivos en memoria, sin servicios reales.");
    if (process.argv.includes("--cartera") && [null, "admin"].includes(perfil)) {
      console.log("Pagos → Cartera: buscá LOCAL-001 para probar un cobro ficticio de $25 pendiente de acreditar e imputar.");
    }
    if (process.argv.includes("--turismo-caja")) {
      console.log("Caja de Turismo: encontrá a Sofía López y Mateo Díaz, un cobro anónimo y un cierre ficticio en pesos y dólares.");
    }
    if (process.argv.includes("--nucleo")) {
      if (perfil === "vendedor") console.log("Comercial: abrí Propuesta ficticia para sexto para revisar la reunión y el borrador.");
      if ([null,"admin","atencion"].includes(perfil)) {
        console.log("Atención: buscá el contrato 66727. Mateo está pendiente de aprobación.");
      }
      if ([null,"admin","caja","agencia"].includes(perfil) && process.argv.includes("--mora")) {
        console.log("Caja: buscá a Bruno para probar mora, cobro y rehabilitación.");
      }
    }
  });
})();
