const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../assets/js/modules/groups.js'),'utf8'),context);
const {normalizeGroup,groupId}=context.window.ElAngelAzulGroups;
test('una fila incompleta conserva los desconocidos sin asignar datos de ejemplo',()=>{
 const source={id:'grupo-ficticio',nivel:'',viaje:'',colegio:'Colegio ficticio',curso:'',division:'',colegioId:'colegio-ficticio',estado:'Cerrado'};
 const result=normalizeGroup(source);
 for(const field of ['id','nivel','viaje','colegio','colegioId','curso','division','estado'])assert.equal(result[field],source[field]);
 assert.equal(normalizeGroup(JSON.parse(JSON.stringify(result))).viaje,'');
 assert.equal(source.curso,'');
});
test('los campos ausentes tampoco inventan colegio, nivel, viaje o curso',()=>{
 const result=normalizeGroup({id:'grupo-incompleto'});
 for(const field of ['nivel','viaje','colegio','colegioId','curso','division'])assert.equal(result[field],'');
});
test('un grupo completo conserva identidad y valores al normalizar y volver a leer',()=>{
 const source={nivel:'Primaria',viaje:'Villa Carlos Paz 2029',colegio:'Escuela ficticia',curso:'6°',division:'B',estado:'Activo',pasajerosEsperados:20,pasajeros:[{id:'pax-ficticio'}]};
 const result=normalizeGroup(source);assert.equal(result.id,groupId(source.nivel,source.viaje,source.colegio,source.curso,source.division));
 for(const field of Object.keys(source))assert.equal(result[field],source[field]);
 const reread=normalizeGroup(JSON.parse(JSON.stringify(result)));assert.equal(reread.id,result.id);assert.equal(reread.viaje,source.viaje);assert.equal(reread.pasajeros[0].id,'pax-ficticio');
});
