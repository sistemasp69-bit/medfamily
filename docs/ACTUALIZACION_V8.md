# MedFamily V8 — Administración local, documentos hospitalarios y privacidad

Base: rama main de MedFamily con V7.1 (migración 08). La actualización es incremental; no sustituye `.env`, no modifica los datos de autenticación ni elimina familias ni registros existentes. No vuelva a ejecutar 01–08 sobre producción.

## Instalación
1. Desde PowerShell, en la raíz de MedFamily, compruebe `git status` y `git pull --ff-only origin main`. Si hay cambios locales, conserve una copia y no fuerce la aplicación del parche.
2. Ejecute `git apply --check "$env:USERPROFILE\Downloads\MedFamily_V8_AdminLocal.patch"`, y solo si termina sin errores, `git apply "$env:USERPROFILE\Downloads\MedFamily_V8_AdminLocal.patch"`.
3. Copie `supabase/09_ADMIN_LOCAL_DOCUMENTOS_PRIVACIDAD.sql` a SQL Editor del proyecto MedFamily y ejecute una vez. El script transaccional no borra registros, activa RLS en su nueva tabla privada y modifica permisos.
4. Desde `frontend`, ejecute `npm.cmd ci`, `npm.cmd run build` y `npm.cmd run dev`. Abra la URL local.
5. Pruebe los flujos de abajo; solo entonces suba los cambios a Git. Compruebe que `frontend/.env` está ignorado: `git check-ignore frontend/.env`.
6. `git add -A`, `git commit -m "MedFamily V8 - Administracion local y documentos clinicos"`, `git push origin main`.

## Roles
- Administrador principal: sistemasp69@gmail.com. Administra todos los grupos, habilita/revoca administradores locales.
- Administrador local: solicita el rol al registrarse (o desde Mi familia), confirma correo, inicia sesión y espera aprobación. Tras aprobar, pulsa Comprobar estado. Posee acceso global de edición, excepto conceder/revocar administradores locales.
- Administrador familiar: requiere el código previo V7.1. Puede crear una familia propia, gestionar las fichas y permisos. Los administradores globales pueden emitir códigos de administrador familiar y crear familias para titulares autorizados que aún no tienen una. Las familias históricas múltiples no se eliminan.
- Miembro: consulta resumen, familias compartidas, directorio básico (nombre, parentesco, estado) y únicamente su propia ficha verificada; puede visualizar y descargar su expediente, sin editarlo.
- Cuidador: conserva acceso a recordatorios de las fichas asignadas.
- Para cambiar un miembro a cuidador o viceversa: revocar el acceso familiar previo y enviar otra invitación con el nuevo rol y ficha. No se exponen contraseñas.

## Pruebas de aceptación con datos ficticios
1. Principal: editar nombre de grupo; añadir ficha, editar datos, activar/desactivar ficha; invitar por ID corto o email, cancelar invitación, revocar acceso; agregar/editar registro clínico; asignar cuidador. Revisar exportación PDF.
2. Registrar cuenta de administrador local, confirmar email y abrir Mi familia. Comprobar estado pendiente y que no acceda a datos globales.
3. Principal: Administradores locales > Autorizar. Desde la segunda cuenta, Comprobar estado. Confirmar que ahora ve/edita todos los grupos, pero no puede gestionar administradores locales.
4. Principal: Revocar. Comprobar que el usuario pierde acceso global; la interfaz comprueba el estado cada 15 segundos mientras esté en el panel global. Permisos familiares independientes se mantienen.
5. Líder: crear dos fichas ficticias e invitar a un miembro con ficha seleccionada. Miembro: aceptar invitación, comprobar directorio básico y que en Centro médico solo aparece su ficha; no debe aparecer formulario de edición ni información de los demás. Si la invitación no vinculó ninguna ficha, no se mostrará expediente clínico hasta que se asigne y acepte una.
6. En Centro médico > Documentos adjuntos, seleccionar ficha, añadir estudio, escoger Ecografía, escribir título, fecha, institución y observaciones; cargar PDF/PNG/JPEG/DICOM (hasta 50 MB). Guardar, abrir y descargar. Repetir con Otros. El visor DICOM existente admite imágenes monocromáticas sin compresión compatibles; el botón Descargar original sirve también para documentos que no se pueden previsualizar.
7. Exportar historial completo PDF abre la impresión del navegador: seleccionar Guardar como PDF. El informe enumera archivos adjuntos; para obtener su contenido, usar Descargar original. Los archivos se mantienen en el bucket privado.
8. Revocar acceso del miembro y comprobar que ya no puede leer su expediente ni el directorio del grupo.
9. No usar datos médicos reales sin evaluación de seguridad, privacidad y autorización institucional. La modificación se probó en una base PostgreSQL local simulada con los esquemas previos, no en el Supabase de producción. Las URLs firmadas emitidas antes de una revocación expiran al terminar su vigencia.

## Comprobaciones realizadas
- Compilación TypeScript + Vite.
- Migraciones 01, 03, 04, 06, 07, 08 y 09 sobre una base PostgreSQL de prueba; 09 repetible.
- Aprobación/revocación principal, intento de autoautorización rechazado, acceso global de edición, invitación y revocación, directorio mínimo, acceso clínico propio, bloqueo de escritura clínica y almacenamiento de miembros, denegación a cuentas externas y conservación de familias históricas.
- Se conserva el sistema actual de correo confirmado sin TOTP. No se cambia la URL de GitHub Pages.
