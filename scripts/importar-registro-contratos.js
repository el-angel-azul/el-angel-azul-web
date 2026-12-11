// Simula la carga del Excel maestro de contratos. Nunca graba: no tiene modo de aplicar y no
// usa DATABASE_URL. Guardá una copia .xlsx fuera del repo.
//
// Uso: node scripts/importar-registro-contratos.js ruta/al/registro.xlsx [--detalle]
require('./helpers/sin-secretos');
const fs = require('node:fs');
const {readRegistry, simulate, summary} = require('../lib/registry-import');

async function main() {
  const args = process.argv.slice(2);
  const files = args.filter(arg => !arg.startsWith('--'));
  if (files.length !== 1 || args.some(arg => arg.startsWith('--') && arg !== '--detalle')) {
    console.error('Este importador solo simula. Uso: node scripts/importar-registro-contratos.js registro.xlsx [--detalle]');
    process.exitCode = 1;
    return;
  }
  const data = readRegistry(fs.readFileSync(files[0]));
  console.log(summary(data, await simulate(data), {detail: args.includes('--detalle')}));
}

main().catch(error => {
  console.error('No se pudo leer el archivo: ' + error.message);
  process.exitCode = 1;
});
