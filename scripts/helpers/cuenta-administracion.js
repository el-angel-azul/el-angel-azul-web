// Atención es de consulta: los recorridos que registran trámites usan una cuenta con perfil Administración.
async function crearCuentaAdministracion(pool,username) {
  await pool.query(`insert into admin_usuarios(username,nombre,rol,perfil_asignado) values($1,$1,'agencia','administracion')
    on conflict(username) do update set perfil_asignado=excluded.perfil_asignado`,[username]);
}

// Cambia la cuenta dentro del mismo navegador y recarga para que la pantalla tome el perfil nuevo.
async function cambiarCuenta(page,origin,username) {
  const response=await page.context().request.post(origin+'/api/admin/login',{
    headers:{Origin:origin},data:{username,password:process.env['EAA_'+username.toUpperCase()+'_PASSWORD']}
  });
  if(response.status()!==200) throw new Error('No se pudo cambiar a la cuenta '+username);
  await page.reload();
}

module.exports={crearCuentaAdministracion,cambiarCuenta};
