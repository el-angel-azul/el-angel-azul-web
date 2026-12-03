// Diagnóstico local del formato histórico de pasajeros. Solo lee el Excel.
const fs=require('node:fs');

const schemas={
  PASAJEROS:['contrato_codigo','pasajero_dni','grupo_codigo','viaje_codigo','total_personalizado'],
  VIAJES_GRUPOS:['grupo_codigo','viaje_codigo','total_viaje'],
  CUOTAS:['contrato_codigo','pasajero_dni','cuota_numero','cuota_monto','cuota_vencimiento','cuota_estado'],
  PAGOS:['contrato_codigo','pasajero_dni','pago_fecha','pago_monto','pago_medio','pago_estado','cuota_asociada']
};

const key=(...parts)=>JSON.stringify(parts);
const passengerKey=row=>key(row.contrato_codigo,row.pasajero_dni);
const groupKey=row=>key(row.viaje_codigo,row.grupo_codigo);
const cents=value=>{
  if(!/^\d{1,13}([.,]\d{1,2})?$/.test(value)) return null;
  const [whole,fraction='']=value.split(/[.,]/);
  return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
};

function normalizedDate(value) {
  const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso=match?`${match[3]}-${match[2]}-${match[1]}`:value;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso)&&!iso.startsWith('0000')&&
    Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:null;
}

function readRows(workbook,xlsx,name) {
  const sheet=workbook.Sheets[name];
  if(!sheet) throw new Error(`Falta la hoja ${name}.`);
  const data=xlsx.utils.sheet_to_json(sheet,{header:1,range:0,blankrows:true,defval:'',raw:false});
  const headers=(data.shift()||[]).map(value=>String(value).trim());
  const entries=schemas[name].map(header=>{
    const index=headers.indexOf(header);
    if(index<0||headers.lastIndexOf(header)!==index) throw new Error(`${name}: columna obligatoria ausente o duplicada (${header}).`);
    return [header,index];
  });
  return data.flatMap((values,index)=>{
    if(!values.some(value=>String(value).trim())) return [];
    return [{hoja:name,fila:index+2,...Object.fromEntries(entries.map(([header,column])=>[header,String(values[column]??'').trim()]))}];
  });
}

function preview(workbook,xlsx) {
  const tables=Object.fromEntries(Object.keys(schemas).map(name=>[name,readRows(workbook,xlsx,name)]));
  const alerts=[];
  const flag=(row,motivo)=>alerts.push({hoja:row.hoja,fila:row.fila,motivo});
  function unique(rows,identify,valid) {
    const map=new Map();
    const duplicates=new Set();
    for(const row of rows) {
      if(!valid(row)){flag(row,'Identificador vacío o inválido');continue;}
      const id=identify(row);
      if(duplicates.has(id)){flag(row,'Identificador duplicado');continue;}
      if(map.has(id)){
        flag(map.get(id),'Identificador duplicado');
        flag(row,'Identificador duplicado');
        duplicates.add(id);
        map.delete(id);
      } else map.set(id,row);
    }
    return map;
  }

  const groups=unique(tables.VIAJES_GRUPOS,groupKey,row=>row.viaje_codigo&&row.grupo_codigo);
  const passengers=unique(tables.PASAJEROS,passengerKey,row=>row.contrato_codigo&&/^\d{7,8}$/.test(row.pasajero_dni));
  const quotas=unique(tables.CUOTAS,row=>key(passengerKey(row),row.cuota_numero),
    row=>row.contrato_codigo&&row.pasajero_dni&&/^[1-9]\d*$/.test(row.cuota_numero));
  const balances=new Map();
  for(const [id,row] of passengers) {
    const group=groups.get(groupKey(row));
    if(!group) flag(row,'Viaje y grupo sin vínculo inequívoco');
    const contractTotal=cents(row.total_personalizado||group?.total_viaje||'');
    if(contractTotal===null||contractTotal<=0n) flag(row,'Total del pasajero o del grupo inválido');
    balances.set(id,{row,contractTotal,scheduled:0n,confirmed:0n});
  }
  const installments=new Map();
  for(const [id,row] of quotas) {
    const balance=balances.get(passengerKey(row));
    const amount=cents(row.cuota_monto);
    if(!balance){flag(row,'Cuota sin pasajero y contrato vinculados');continue;}
    if(amount===null||amount<=0n||!normalizedDate(row.cuota_vencimiento)||
       !['pagada','en_revision','pendiente','vencida'].includes(row.cuota_estado)){
      flag(row,'Importe, vencimiento o estado de cuota inválido');continue;
    }
    balance.scheduled+=amount;
    installments.set(id,{row,amount,assigned:0n});
  }
  const payments=unique(tables.PAGOS,row=>key(passengerKey(row),normalizedDate(row.pago_fecha)||row.pago_fecha,cents(row.pago_monto)?.toString(),
    row.pago_medio.toLowerCase(),row.cuota_asociada),row=>row.contrato_codigo&&row.pasajero_dni);
  for(const row of payments.values()) {
    const balance=balances.get(passengerKey(row));
    const amount=cents(row.pago_monto);
    const quota=installments.get(key(passengerKey(row),row.cuota_asociada));
    if(!balance){flag(row,'Pago sin pasajero y contrato vinculados');continue;}
    if(amount===null||amount<=0n||!normalizedDate(row.pago_fecha)||!row.pago_medio||
       !['confirmado','en_revision','anulado','rechazado'].includes(row.pago_estado)){
      flag(row,'Importe, fecha, medio o estado de pago inválido');continue;
    }
    if(row.cuota_asociada&&!quota) flag(row,'Pago vinculado a una cuota inexistente o ambigua');
    if(row.pago_estado!=='confirmado') continue;
    balance.confirmed+=amount;
    if(quota) quota.assigned+=amount;
  }
  for(const {row,amount,assigned} of installments.values()) {
    if(assigned>amount) flag(row,'Los cobros confirmados exceden la cuota');
    if((assigned>=amount)!==(row.cuota_estado==='pagada')) flag(row,'El estado de cuota difiere de los cobros confirmados vinculados');
  }
  const accounts=[];
  for(const {row,contractTotal,scheduled,confirmed} of balances.values()) {
    if(contractTotal!==null&&scheduled!==contractTotal) flag(row,'La suma de cuotas difiere del total histórico');
    if(contractTotal!==null&&confirmed>contractTotal) flag(row,'Los cobros superan el total histórico');
    accounts.push({fila:row.fila,total_centavos:contractTotal?.toString()??null,cuotas_centavos:String(scheduled),
      cobrado_centavos:String(confirmed),saldo_centavos:contractTotal===null?null:String(contractTotal-confirmed)});
  }
  return {filas:Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,rows.length])),cuentas:accounts,
    observaciones:alerts.sort((a,b)=>a.hoja.localeCompare(b.hoja)||a.fila-b.fila)};
}

if(require.main===module) {
  try {
    const [file,...extra]=process.argv.slice(2);
    if(!file||extra.length||!process.env.EAA_XLSX_PATH) {
      throw new Error('Uso: EAA_XLSX_PATH=/ruta/a/xlsx node scripts/previsualizar-historicos.js archivo.xlsx');
    }
    const xlsx=require(process.env.EAA_XLSX_PATH);
    const workbook=xlsx.read(fs.readFileSync(file));
    console.log(JSON.stringify(preview(workbook,xlsx),null,2));
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}

module.exports={preview};
