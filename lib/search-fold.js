// Plegado SQL común para buscar sin acentos ni eñes: «Nunez» encuentra «Núñez».
const fold = expression => `lower(translate(${expression},'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun'))`;

module.exports = {fold};
