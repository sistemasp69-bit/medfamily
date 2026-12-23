# MedFamily V7.1 — Familia única y autorización de administradores familiares
**Fecha:** 23/12/2026 · Joseph David Bermeo Chiliquinga.

## Qué cambia
- El administrador general continúa siendo **sistemasp69@gmail.com**, con acceso de consulta global. Ninguna cuenta puede obtener ese rol mediante el registro.
- En registro, se elige **Miembro** o **Administrador familiar**. Los dos comienzan como cuentas de miembro. Si se elige administrador, después de confirmar el correo e iniciar sesión se envía la solicitud al panel general. El permiso no depende de metadatos de usuario ni de un botón del navegador.
- El administrador general abre **Solicitudes de administrador**, revisa el correo confirmado y pulsa **Generar código**. El código de 12 caracteres aparece en el panel, se comparte por un canal privado con el solicitante y se introduce en **Mi familia → Administrador familiar**. No se envía automáticamente por correo. Caduca a los 30 minutos, se bloquea tras cinco intentos incorrectos, se liga a una cuenta y sólo se usa una vez. La base almacena únicamente su hash y estado; una nueva emisión invalida la anterior.
- Los miembros sin rol de administrador no pueden crear familias. Al iniciar sesión se muestran sus invitaciones recibidas; únicamente acceden a los grupos autorizados. El flujo V7 de creación de usuarios por correo y contraseña inicial, invitación por ID/usuario y asignación de cuidadores se conserva.
- Cada administrador familiar puede crear **una única familia propia**. Al crearla se oculta el formulario de creación y aparece la opción de invitar integrantes. La restricción se aplica también en PostgreSQL e impide duplicados por solicitudes simultáneas.
- No se eliminan las familias creadas antes de esta actualización, aunque una misma cuenta tenga varias. Esas cuentas mantienen su acceso y no pueden crear otra. Los líderes existentes sin ninguna familia y sin autorización pasan a miembro; pueden solicitar un código. Las familias ajenas a las que una persona haya sido invitada mantienen su acceso autorizado.
- Se incorpora en el archivo 07 el índice de compatibilidad de family_members que se había creado manualmente en la instalación previa. **No vuelvas a ejecutar 07 después de 08.**

## Instalar sobre MedFamily V7 ya publicada

Abre PowerShell en la raíz:
```powershell
cd "C:\Users\yxvmd\Downloads\MedFamily_Entrega_Integral\MedFamily"
git status
git pull --ff-only origin main
git apply --check "$env:USERPROFILE\Downloads\MedFamily_V71_FamiliaUnica.patch"
```
Si y sólo si la comprobación no muestra errores:
```powershell
git apply "$env:USERPROFILE\Downloads\MedFamily_V71_FamiliaUnica.patch"
Get-Content ".\supabase\08_AUTORIZACION_LIDER_FAMILIA_UNICA.sql" -Raw | Set-Clipboard
```
En Supabase, abre el proyecto MedFamily → SQL Editor → New query, pega y ejecuta. Ejecuta únicamente 08 sobre V7 existente. La migración se ejecuta en una transacción, habilita RLS para ambas tablas privadas y no elimina registros. Si algo falla, detente y revisa el mensaje. El código comprueba que V7 exista. Conserva la confirmación de correo activada.

## Pruebas antes de publicar
```powershell
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```
1. Ingresa como líder existente: no hay botón para crear una segunda familia.
2. Registra una cuenta nueva de tipo miembro y confirma el correo. Entra a Roles y permisos; no puede crear familias, pero puede aceptar una invitación.
3. Registra otra cuenta como administrador familiar; confirma correo y entra. Aparece el estado de la solicitud.
4. Ingresa como sistemasp69@gmail.com en otra sesión (otro navegador o ventana privada). Abre Solicitudes de administrador, emite el código de la cuenta solicitante y entrégaselo por un medio privado.
5. En la cuenta solicitante, actualiza el estado e introduce el código. Ahora puedes crear una sola familia. Prueba el código en otra cuenta, después de haberlo usado y tras su vencimiento: no debe servir.
6. Comprueba que el panel general conserva los datos y los reportes PDF anteriores.

Cuando funcione todo, detén Vite con Ctrl+C y publica:
```powershell
cd ..
git add frontend/src/main.tsx frontend/src/GlobalAdmin.tsx frontend/src/IdentityAccess.tsx frontend/src/LeaderAuthorization.tsx supabase/07_ADMIN_IDENTIDAD_REPORTES.sql supabase/08_AUTORIZACION_LIDER_FAMILIA_UNICA.sql ACTUALIZACION_V71.md
git status
git commit -m "MedFamily V7.1 - Familia unica y autorizacion de administradores"
git push origin main
git status
```
La publicación conserva el enlace anterior si no se cambia GitHub Pages.

## Verificación de preparación
Compilación local React/TypeScript/Vite y pruebas SQL con PostgreSQL embebido (PGlite), incluyendo migración repetida, grupo antiguo conservado, rollups de permisos, rechazo de elevación por metadatos, intento de emisión por miembro, código ligado a cuenta, bloqueo, vencimiento, un solo uso, y aceptación de invitación. No se ha aplicado la migración al Supabase real ni publicado frontend desde este entorno; confirmar los flujos reales de autenticación y correo antes de entregar. Proyecto académico: usar datos ficticios.
