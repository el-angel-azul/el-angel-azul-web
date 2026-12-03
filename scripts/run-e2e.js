require('./helpers/sin-secretos');

const { spawnSync } = require('node:child_process');
const { readdirSync } = require('node:fs');
const { join } = require('node:path');

const directory = join(__dirname,'e2e');
const suites = readdirSync(directory).filter(name=>name.endsWith('.e2e.js')).map(name=>name.slice(0,-7)).sort();
const requested = process.argv.slice(2);
const selected = requested.length ? [...new Set(requested)] : suites;
const unknown = selected.filter(name=>!suites.includes(name));

if (unknown.length) {
  console.error('Pruebas desconocidas: '+unknown.join(', '));
  console.error('Disponibles: '+suites.join(', '));
  process.exitCode = 1;
} else {
  const failed = [];
  for (const name of selected) {
    console.log('\n'+name);
    const run = spawnSync(process.execPath,[join(directory,name+'.e2e.js')],{
      stdio:'inherit',
      env:{...process.env,PLAYWRIGHT_CHANNEL:process.env.PLAYWRIGHT_CHANNEL||'chrome'}
    });
    if (run.error) console.error(run.error.message);
    if (run.status!==0) failed.push(name);
  }
  console.log('\n'+(selected.length-failed.length)+'/'+selected.length+' suites de navegador aprobadas.');
  if (failed.length) {
    console.error('Revisar: '+failed.join(', '));
    process.exitCode = 1;
  }
}
