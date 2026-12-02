// assets/js/modules/medical-validation.js
// Reglas de la ficha médica compartidas por el formulario (navegador) y por el servidor,
// para que ambos validen exactamente lo mismo.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ElAngelAzulMedicalValidation = api;
})(typeof self !== "undefined" ? self : this, function () {
  const GRUPOS_SANGUINEOS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "0+", "0-", "No sé"];
  const COBERTURAS = { obra_social: "Obra social", prepaga: "Prepaga", sin_cobertura: "Sin cobertura médica" };
  const PARENTESCOS = ["Madre", "Padre", "Tutor legal", "Abuelo/a", "Tío/a", "Hermano/a mayor", "Otro"];
  const CONDICIONES = {
    asma: "Asma",
    diabetes: "Diabetes",
    epilepsia: "Epilepsia o convulsiones",
    cardiaca: "Afección cardíaca",
    hipertension: "Hipertensión",
    celiaquia: "Celiaquía",
    migranas: "Migrañas frecuentes",
    salud_mental: "Salud mental o neurodesarrollo",
    otra: "Otra"
  };
  const VACUNA = { si: "Sí, al día", no: "No", no_sabe: "No sé" };
  // Preguntas de sí/no: el «No» es una respuesta explícita, nunca un campo vacío.
  const PREGUNTAS = {
    alergias: "¿Tiene alergias (alimentos, medicamentos, picaduras u otras)?",
    medicacion: "¿Toma medicación de forma habitual?",
    dieta: "¿Sigue una dieta especial?",
    cirugias: "¿Tuvo cirugías o internaciones en el último año?",
    limitaciones: "¿Tiene alguna limitación para la actividad física?"
  };
  const DETALLES = {
    alergias: "Indicá a qué es alérgico y qué reacción tiene",
    medicacion: "Indicá nombre, dosis y horario",
    dieta: "Indicá qué alimentos debe evitar",
    cirugias: "Indicá qué tuvo y cuándo",
    limitaciones: "Indicá cuál y qué actividades evitar"
  };

  const texto = (valor) => (typeof valor === "string" ? valor.replace(/\s+/g, " ").trim() : "");
  const telefono = (valor) => {
    const limpio = texto(valor).replace(/[^\d+]/g, "");
    const digitos = limpio.replace(/\D/g, "");
    return digitos.length >= 8 && digitos.length <= 15 ? limpio : "";
  };

  // Devuelve { ok, errores: { campo: mensaje }, datos } con los datos ya limpios.
  function validarFichaMedica(entrada) {
    const errores = {};
    const origen = entrada && typeof entrada === "object" && !Array.isArray(entrada) ? entrada : {};
    const error = (campo, mensaje) => { if (!errores[campo]) errores[campo] = mensaje; };
    const datos = {};

    datos.grupoSanguineo = texto(origen.grupoSanguineo);
    if (!GRUPOS_SANGUINEOS.includes(datos.grupoSanguineo)) error("grupoSanguineo", "Elegí el grupo sanguíneo o «No sé».");

    const cobertura = origen.cobertura && typeof origen.cobertura === "object" ? origen.cobertura : {};
    datos.cobertura = { tipo: texto(cobertura.tipo), nombre: texto(cobertura.nombre), afiliado: texto(cobertura.afiliado) };
    if (!COBERTURAS[datos.cobertura.tipo]) error("cobertura", "Elegí el tipo de cobertura médica.");
    else if (datos.cobertura.tipo === "sin_cobertura") { datos.cobertura.nombre = ""; datos.cobertura.afiliado = ""; }
    else {
      if (!datos.cobertura.nombre || datos.cobertura.nombre.length > 80) error("cobertura.nombre", "Escribí el nombre de la obra social o prepaga (hasta 80 caracteres).");
      if (!datos.cobertura.afiliado || datos.cobertura.afiliado.length > 40) error("cobertura.afiliado", "Escribí el número de afiliado (hasta 40 caracteres).");
    }

    const contactos = Array.isArray(origen.contactos) ? origen.contactos.slice(0, 2) : [];
    datos.contactos = contactos.map((fila) => {
      const base = fila && typeof fila === "object" ? fila : {};
      return { nombre: texto(base.nombre), parentesco: texto(base.parentesco), telefono: telefono(base.telefono) };
    });
    if (!datos.contactos.length) error("contactos.0.nombre", "Cargá al menos un contacto de emergencia.");
    datos.contactos.forEach((fila, i) => {
      if (!fila.nombre || fila.nombre.length > 80) error(`contactos.${i}.nombre`, "Escribí el nombre del contacto (hasta 80 caracteres).");
      if (!PARENTESCOS.includes(fila.parentesco)) error(`contactos.${i}.parentesco`, "Elegí el parentesco.");
      if (!fila.telefono) error(`contactos.${i}.telefono`, "Escribí un teléfono válido, con característica y sin 0 ni 15.");
    });

    const medico = origen.medico && typeof origen.medico === "object" ? origen.medico : {};
    datos.medico = { nombre: texto(medico.nombre), telefono: texto(medico.telefono) ? telefono(medico.telefono) : "" };
    if (datos.medico.nombre.length > 80) error("medico.nombre", "El nombre del médico admite hasta 80 caracteres.");
    if (texto(medico.telefono) && !datos.medico.telefono) error("medico.telefono", "Escribí un teléfono válido para el médico o dejalo vacío.");

    for (const clave of Object.keys(PREGUNTAS)) {
      const fila = origen[clave] && typeof origen[clave] === "object" ? origen[clave] : {};
      const tiene = fila.tiene === true;
      const detalle = tiene ? texto(fila.detalle) : "";
      datos[clave] = { tiene, detalle };
      if (typeof fila.tiene !== "boolean") error(clave, "Respondé sí o no.");
      else if (tiene && (!detalle || detalle.length > 500)) error(`${clave}.detalle`, `${DETALLES[clave]} (hasta 500 caracteres).`);
    }

    const condiciones = Array.isArray(origen.condiciones) ? origen.condiciones : [];
    datos.condiciones = [...new Set(condiciones.map(texto))].filter((clave) => CONDICIONES[clave]);
    if (datos.condiciones.length !== new Set(condiciones.map(texto)).size) error("condiciones", "Hay una condición que no está en la lista.");
    datos.condicionesOtra = datos.condiciones.includes("otra") ? texto(origen.condicionesOtra) : "";
    if (datos.condiciones.includes("otra") && (!datos.condicionesOtra || datos.condicionesOtra.length > 200)) error("condicionesOtra", "Escribí cuál es la otra condición (hasta 200 caracteres).");

    datos.vacunaAntitetanica = texto(origen.vacunaAntitetanica);
    if (!VACUNA[datos.vacunaAntitetanica]) error("vacunaAntitetanica", "Indicá si la vacuna antitetánica está al día.");

    datos.necesidadesEspeciales = texto(origen.necesidadesEspeciales);
    if (datos.necesidadesEspeciales.length > 500) error("necesidadesEspeciales", "Las necesidades especiales admiten hasta 500 caracteres.");
    datos.observaciones = texto(origen.observaciones);
    if (datos.observaciones.length > 1000) error("observaciones", "Las observaciones admiten hasta 1.000 caracteres.");

    const autorizaciones = origen.autorizaciones && typeof origen.autorizaciones === "object" ? origen.autorizaciones : {};
    datos.autorizaciones = { atencionUrgencia: autorizaciones.atencionUrgencia === true, medicacionComun: autorizaciones.medicacionComun === true };
    if (!datos.autorizaciones.atencionUrgencia) error("autorizaciones.atencionUrgencia", "Es necesaria la autorización para la atención médica de urgencia.");

    return { ok: Object.keys(errores).length === 0, errores, datos };
  }

  return { GRUPOS_SANGUINEOS, COBERTURAS, PARENTESCOS, CONDICIONES, VACUNA, PREGUNTAS, DETALLES, validarFichaMedica };
});
