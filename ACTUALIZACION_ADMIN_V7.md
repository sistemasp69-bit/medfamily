# MedFamily V7 — Administración general, identidad y reportes

**Fecha:** 22/12/2026 · **Autor del proyecto:** Joseph David Bermeo Chiliquinga

Esta actualización se preparó sobre la rama main de sistemasp69-bit/medfamily. No sustituye la configuración .env, no cambia la URL publicada ni reinstala la base de datos. Conserva los datos existentes. Usa datos ficticios para la entrega académica.

## 1. Modelo de acceso

| Rol | Alcance | Facultades |
| --- | --- | --- |
| Administrador general | Todas las familias de MedFamily | Ver grupos, integrantes, cuentas, correos confirmados, invitaciones, roles, fichas, documentos y auditoría; exportar historiales. Solo lectura sobre datos de otras familias. |
| Líder | Grupos propios | Crear familias, registrar fichas, invitar a cuentas, asignar cuidador, revocar accesos y administrar expedientes autorizados. |
| Integrante | Familias a las que fue invitado | Aceptar invitaciones y usar su ficha clínica asignada conforme a los permisos existentes. |
| Cuidador | Pacientes asignados y grupo aceptado | Consultar recordatorios autorizados. No tiene acceso global a historias clínicas. |

La cuenta general se vincula en SQL al ID interno de **sistemasp69@gmail.com**, correo ya existente y confirmado. La cuenta no se puede convertir en administradora mediante formularios o metadatos del usuario. Los UUID siguen existiendo internamente por integridad referencial, pero no se solicitan para invitar. El administrador no accede a contraseñas, claves privadas o tokens.

## 2. Instalar en Windows

Abre PowerShell en la carpeta MedFamily de tu ordenador:

```powershell
cd "C:\Users\yxvmd\Downloads\MedFamily_Entrega_Integral\MedFamily"
git status
git pull --ff-only origin main
```

Si hay cambios locales sin guardar, detente y respáldalos primero; no uses reset --hard. Descomprime el ZIP en Descargas (carpeta MedFamily_Admin_V7_CORREGIDO). Aplica el parche desde la raíz:

```powershell
$parche = "$env:USERPROFILE\Downloads\MedFamily_Admin_V7_CORREGIDO\MedFamily_Admin_V7_CORREGIDO.patch"
git apply --check "$parche"
git apply "$parche"
git status
```

Si git apply --check muestra un error, no fuerces la aplicación: revisa las modificaciones locales y el estado de la rama. Se construyó contra los archivos de main verificados por sus SHA.

## 3. Actualizar Supabase (una sola vez, en MedFamily)

1. Ingresa al panel de Supabase, selecciona el proyecto MedFamily existente. No el proyecto de tienda ni otros proyectos.
2. Authentication > Users: confirma que existe **sistemasp69@gmail.com** y que Email Confirmed está registrado. NO crees una segunda cuenta con otro correo parecido.
3. Authentication > Sign In / Providers > Email: conserva Confirm email activado. Mantén SMTP configurado y el mensaje de bienvenida existente. Para registro por líder, confirma también que se permiten nuevos registros.
4. Si puedes, guarda un respaldo de la base antes de modificarla; no ejecutes 01 ni 03 de nuevo.
5. En PowerShell copia el SQL al portapapeles:

```powershell
Get-Content ".\supabase\07_ADMIN_IDENTIDAD_REPORTES.sql" -Raw | Set-Clipboard
```

6. Abre SQL Editor > New query, pega y pulsa Run. El script contiene DDL, habilita RLS explícitamente en las tablas nuevas, crea políticas SELECT y reemplaza permisos de las operaciones antiguas de invitación. Si aparece una advertencia de operaciones destructivas, examina que el script sea exactamente 07: contiene revocaciones de acceso de funciones antiguas y reemplazos de políticas/triggers, además de retirar asignaciones de cuidadores al revocar accesos; no elimina usuarios ni historias clínicas. Si aparece opción de RLS, elige Run and enable RLS (el propio script lo activa). Si hay error, no ejecutes las otras migraciones al azar; la transacción revierte el cambio.
7. Cierra sesión en MedFamily y vuelve a entrar tras desplegar el nuevo frontend.

## 4. Ejecutar y comprobar

```powershell
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

Abre http://127.0.0.1:5173/ (o el puerto que indique Vite). Si el navegador sigue mostrando la versión anterior, Ctrl+F5. El archivo frontend/.env debe continuar en tu equipo y no debe ir a Git.

## 5. Flujo funcional

- Registra una cuenta: elige Líder si va a crear familias o Integrante si recibirá invitaciones. El correo completo se valida en la interfaz; la prueba de control del correo es el enlace enviado por Supabase. Se mantiene el inicio de sesión con correo y contraseña sin TOTP obligatorio.
- En Resumen y Roles y permisos aparece un ID único de seis caracteres y un nombre de usuario derivado del correo con sufijo único. Estas identidades son persistentes y se asignan automáticamente. Las cuentas anteriores también reciben identidad. Las cuentas anteriores que ya podían crear familias conservan esa posibilidad.
- Líder: Grupos > Crear grupo; Integrantes > Nuevo integrante. **Guardar e invitar / crear cuenta** guarda la ficha y abre Roles y permisos con esa ficha seleccionada. Para una cuenta existente, escribe su ID o usuario; para una cuenta nueva, utiliza su correo y, opcionalmente, contraseña inicial temporal (al menos 12 caracteres). El sistema solicita el registro a Supabase desde un cliente separado para no cerrar la sesión del líder.
- El nuevo usuario confirma el correo e inicia sesión; después abre Roles y permisos y acepta la invitación. Si tenía una cuenta, usa su contraseña habitual. Si se omitió la contraseña inicial, se registra él mismo. La invitación queda guardada aunque falle el envío de correo/registro inicial: puede volver a registrarse desde el login. El destinatario debe usar el correo exacto de la invitación.
- La ficha se vincula automáticamente al aceptar; no necesita copiar UID ni realizar una segunda vinculación. Una ficha clínica sin cuenta (por ejemplo un menor) puede existir sin vincularse. No se pueden asignar dos cuentas activas a una misma ficha ni dos fichas activas a la misma cuenta dentro del grupo.
- Cuidador: selecciona su rol y la ficha a cuidar. Solo verá los recordatorios correspondientes. Si revocas su acceso, se retiran sus asignaciones. El líder también puede asignar o retirar un cuidador activo en Centro médico mediante su nombre de usuario e ID.
- Los usuarios pueden cambiar la contraseña desde el menú de sesión o usar Recuperar acceso. La contraseña inicial nunca se registra en tablas de MedFamily, no aparece en el directorio y no debe enviarse por canales públicos.
- Las invitaciones y vínculos pendientes anteriores se mantienen como excepciones de compatibilidad; ya no existe un formulario para invitar por UUID.
- Administrador general: al entrar con el correo exacto aparece Panel general; selecciona Familias, Cuentas y verificación o Invitaciones. En Familias elige el grupo y la ficha del paciente, navega por categorías clínicas, revisa documentos y auditoría. No hay opción de alterar datos clínicos de otra familia ni forzar la confirmación de un correo ajeno.
- Exportación: Centro médico > seleccionar paciente > Exportar historial completo PDF. Se abre la impresión del navegador; selecciona Guardar como PDF. El PDF contiene datos de identificación, diagnósticos, alergias, antecedentes, cirugías, estudios, recetas, citas y recordatorios en tablas. El historial completo ignora los filtros. Reportes permite exportar el período. El contenido binario de los adjuntos (radiografías, PDF, DICOM) se descarga por separado; el informe enumera los adjuntos.

## 6. Validación antes de publicar

- Admin: ve dos familias diferentes y sus integrantes y documentos; revisa estado de confirmación de cuentas; intenta editar una ficha ajena (no hay botón).
- Líder A: invita por ID y por nombre de usuario, presenta el caso de una cuenta nueva por correo y registra un cuidador.
- Integrante: antes de aceptar no ve el grupo; al aceptar ve su grupo y ficha; no ve otros grupos ni puede crear familias si eligió Integrante.
- Cuidador: no puede consultar historias clínicas completas ni modificar grupos; revisa recordatorios asignados; al revocar, pierde acceso.
- Confirma un correo real de prueba y prueba recuperación de contraseña; si llega a spam, localiza el mensaje y confirma manualmente. Si existen factores MFA antiguos y recovery aún exige AAL2, el propietario de la cuenta debe eliminar los factores antiguos desde Authentication > Users; no desactives Confirm email.
- Exporta una ficha ficticia con registros y adjuntos; comprueba que las tablas se guardan en PDF sin aplicar filtros.
- Verifica también los requisitos anteriores (capas RLS, invitaciones antiguas, documentos, DICOM y recordatorios).

## 7. Publicar en GitHub

Después de que la prueba local y SQL funcionen:

```powershell
cd ..
git add -A
git --no-pager diff --cached --name-only
git check-ignore frontend/.env
git commit -m "MedFamily V7 - Superadmin, identidad, roles y reportes PDF"
git push origin main
git status
```

Revise en GitHub Actions/Pages que el despliegue finalice. La URL permanece si no cambia el repositorio ni la configuración de publicación. Las configuraciones realizadas en el panel de Supabase (usuarios, SMTP y SQL) no se sincronizan al hacer git push.

## 8. Pruebas realizadas durante la preparación

- Compilación TypeScript y Vite: satisfactoria; Vite advierte que el paquete JS supera 500 kB (advertencia no bloqueante).
- PostgreSQL local simulado (PGlite): instalación 01/03/04/06/07 y segunda ejecución de 07; prueba de credenciales/verificación simulada, creación de IDs, denegaciones RLS, invitación por ID, nombre y correo, acceso de cuidador, administrador general global de solo lectura y auditoría. Pruebas satisfactorias.
- No se ha accedido ni aplicado SQL al proyecto MedFamily real: completa las pruebas de Supabase Auth, SMTP, Storage, navegador y GitHub Pages descritas arriba con cuentas ficticias. El proyecto de producción médica real requiere evaluación de privacidad y seguridad aparte.
