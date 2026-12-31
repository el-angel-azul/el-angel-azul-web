const { getPool } = require('./db');
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function validate(input, id) {
  if (!UUID.test(id || '') || !input || typeof input !== 'object' || Array.isArray(input)) throw fail(400, 'Revisá los datos de la consulta.');
  const lead = {};
  for (const [key,max] of Object.entries({rol:30,destino:30,tipoViaje:30,colegio:160,localidad:100,anioViaje:4,nombre:120,whatsapp:25})) {
    if (typeof input[key] !== 'string' || input[key].trim().length > max || /[\u0000-\u001f\u007f]/.test(input[key])) throw fail(400, 'Revisá los datos de la consulta.');
    lead[key] = input[key].trim();
  }
  if (!['madre','padre','tutor','estudiante','docente'].includes(lead.rol) || !['camboriu','carlos-paz','bariloche'].includes(lead.destino) || !['egresados','por-definir'].includes(lead.tipoViaje)) throw fail(400,'Elegí quién consulta y el destino.');
  if (['colegio','localidad','nombre'].some(key=>lead[key].length<2)) throw fail(400,'Completá tu nombre, colegio y localidad.');
  const year = new Date().getFullYear();
  if (!/^\d{4}$/.test(lead.anioViaje) || +lead.anioViaje < year || +lead.anioViaje > year+3) throw fail(400,'Revisá el año del viaje.');
  const digits=lead.whatsapp.replace(/\D/g,'');
  if (!/^[+\d\s().-]+$/.test(lead.whatsapp) || digits.length<10 || digits.length>15 || /^(\d)\1+$/.test(digits)) throw fail(400,'Revisá tu número de WhatsApp.');
  if (input.consentimiento!==true || input.website) throw fail(400,'Revisá la autorización de contacto.');
  lead.consentimiento=true;
  lead.privacidadVersion='vsl-1';
  lead.campaign={};
  for(const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term']) {
    if (typeof input.campaign?.[key]==='string') lead.campaign[key]=input.campaign[key].replace(/[\u0000-\u001f\u007f]/g,'').slice(0,150);
  }
  return lead;
}
async function save(input,id) {
  const lead=validate(input,id);
  const pool=getPool();
  const result=await pool.query(`insert into consultas_campana_estudiantil(id,datos) values($1,$2::jsonb) on conflict(id) do nothing returning id`,[id,JSON.stringify(lead)]);
  if(result.rows.length) return {creada:true,id};
  const prior=(await pool.query('select datos=$2::jsonb as coincide from consultas_campana_estudiantil where id=$1',[id,JSON.stringify(lead)])).rows[0];
  if(!prior?.coincide) throw fail(409,'La consulta anterior cambió. Volvé a abrir el formulario para enviar otra.');
  return {creada:false,id};
}
module.exports={validate,save};
