// DTO interno puro. La fuente original conserva campos, valores y huella sin normalización.
function historicalDocument(identity,formato) {
 if(!identity||typeof identity!=='object'||Array.isArray(identity))return null;
 const tipo=formato===1?'DNI':formato===2?identity.tipoDocumento:null;
 const numero=formato===1?identity.dni:identity.numeroDocumento;
 if(typeof numero!=='string')return null;
 const valid=tipo==='DNI'?/^\d{7,8}$/.test(numero):tipo==='Pasaporte'?/^[A-Z0-9]{6,15}$/.test(numero):['LC','LE'].includes(tipo)&&/^\d{6,8}$/.test(numero);
 return valid?{tipo,numero}:null;
}
function historicalIdentityKey(identity,formato) {
 const doc=historicalDocument(identity,formato);
 return doc?JSON.stringify([identity.contratoCodigo,doc.tipo,doc.numero]):null;
}
module.exports={historicalDocument,historicalIdentityKey};
