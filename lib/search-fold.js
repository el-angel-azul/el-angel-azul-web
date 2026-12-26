// Plegado SQL común para buscar sin acentos ni eñes: «Nunez» encuentra «Núñez».
const fold = expression => `lower(translate(${expression},'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun'))`;

// Además del plegado, las comas y los espacios repetidos cuentan como un solo espacio.
const plain = expression => `btrim(regexp_replace(${fold(expression)},'[,[:space:]]+',' ','g'))`;

// Condición SQL para buscar a una persona como la escribe la oficina: «Núñez, Ángela», «angela nunez»
// o el DNI con puntos. «param» es el parámetro con el texto; «otros», más columnas donde buscarlo.
function personMatches(param, {nombre, apellido, documento, otros = []}) {
  const text = `concat_ws(' ',${[apellido, nombre, apellido, documento, ...otros].filter(Boolean).join(',')})`;
  const match = `strpos(${plain(text)},${plain(param)})>0`;
  return documento ? `(${match} or (${param} ~ '^[0-9]{1,3}([. ][0-9]{3})+$'
    and strpos(${documento},regexp_replace(${param},'[^0-9]','','g'))>0))` : match;
}

module.exports = {fold, personMatches};
