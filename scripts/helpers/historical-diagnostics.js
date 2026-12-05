// Solo estructura pública y posiciones del archivo; nunca valores de la fuente.
const sheets=new Set(['NUMERACIONES','REVISIONES','MOVIMIENTOS','CONTRATO','PLANES','SUSCRIPTORES','TUTORES','COPIA']);
const fields=new Set(`estructura replay referencias registro lote formato procedencia fuente referencia entradas pasajero revisiones movimientos
contratoCodigo dni grupoId viajeId numeroCliente registradoEn operadorOriginal individual numero correlativo fichaId
planAsignadoId clave creadaEn plan autorizacion nombre version moneda total condiciones cuotas concepto vencimiento monto
segundoVencimiento recargoSegundo motivo solicitadaEn solicitadaPor autoridad decision decididaEn decididaPor aplicadaPor
pagosArrastrados creditoPorCuota totalCobrado saldoAnterior nuevoSaldo tipo fecha medio acreditacion pagoClave cuenta
referenciaExtracto fechaAcreditacion cuotaNumero codigo fecha_creacion estado grupo_id viaje_id producto_id fecha_salida
fecha_regreso revision_suscriptores suscriptores fecha_limite_pago inscripcion_abierta planes servicios telefono email activo
archivos cronograma solicitudes tutor apellido pasajeroNombre pasajeroApellido pasajeroNumeroDocumento
tipoDocumento numeroDocumento cuilCuit celular parentesco aceptaCondiciones`.split(/\s+/));
const reasons=Object.freeze({
  validacion:'Revisá la estructura y el dato explícito de este campo.',
  referencias:'La referencia no coincide con un registro válido de la copia.',
  conflicto:'Este dato entra en conflicto con otro registro o con la historia existente.',
  copia:'La copia rechazó este registro. Se revirtió todo el lote.',
  replay:'El lote, su fuente o los registros importados requieren revisión antes de reintentarlo.'
});
function cell(value) {
  if(typeof value!=='string'||value.length>200)return 'estructura';
  const parts=value.split('.');
  if(parts.length>6||parts.some(part=>{
    const match=/^([A-Za-z_][A-Za-z0-9_]*)(?:\[(0|[1-9]\d{0,3})\])?$/.exec(part);
    return !match||!fields.has(match[1])||(match[2]!==undefined&&Number(match[2])>1999);
  }))return 'estructura';
  return value;
}
function safeObservation(value) {
  return value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).every(key=>['hoja','fila','celda','motivo'].includes(key))&&
    sheets.has(value.hoja)&&typeof value.celda==='string'&&cell(value.celda)===value.celda&&
    Object.values(reasons).includes(value.motivo)&&
    (!Object.hasOwn(value,'fila')||Number.isInteger(value.fila)&&value.fila>=1&&value.fila<=2000);
}
function safeHistoricalObservations(value) {
  if(!Array.isArray(value))return [];
  return value.slice(0,20).filter(safeObservation).map(item=>({hoja:item.hoja,celda:item.celda,motivo:item.motivo,
    ...(Object.hasOwn(item,'fila')?{fila:item.fila}:{})}));
}
function createHistoricalDiagnostics(defaultSheet) {
  const hoja=sheets.has(defaultSheet)?defaultSheet:'COPIA';
  function annotate(error,context={}) {
    if(!error||typeof error!=='object')error=new Error('No pudimos completar el ensayo local.');
    // Un wrapper exterior no debe culpar a la última fila ni borrar una
    // observación segura construida por otro validador de la misma llamada.
    const existing=safeHistoricalObservations(error.observaciones);
    if(existing.length){error.observaciones=existing;return error;}
    const observation={hoja:sheets.has(context.hoja)?context.hoja:hoja,celda:cell(context.celda),
      motivo:Object.hasOwn(reasons,context.motivo)?reasons[context.motivo]:reasons.validacion};
    if(Number.isInteger(context.fila)&&context.fila>=1&&context.fila<=2000)observation.fila=context.fila;
    error.observaciones=[observation];return error;
  }
  function at(context,operation) {
    // Capturar solo escalares públicos antes del primer await: un caller puede
    // reutilizar y modificar su objeto de contexto para la siguiente fila.
    const {hoja:requestedSheet,fila,celda,motivo}=context||{};
    const captured={hoja:sheets.has(requestedSheet)?requestedSheet:hoja,celda:cell(celda),
      motivo:Object.hasOwn(reasons,motivo)?motivo:'validacion'};
    if(Number.isInteger(fila)&&fila>=1&&fila<=2000)captured.fila=fila;
    try {
      const result=operation();
      return result&&typeof result.then==='function'?Promise.resolve(result).catch(error=>{throw annotate(error,captured);}):result;
    }catch(error){throw annotate(error,captured);}
  }
  function copy(error,previous,context={}) {
    const safe=safeHistoricalObservations(previous?.observaciones);
    if(error&&typeof error==='object'&&safe.length)error.observaciones=safe;
    return annotate(error,context);
  }
  return Object.freeze({at,annotate,copy});
}
module.exports={createHistoricalDiagnostics,safeHistoricalObservations};
