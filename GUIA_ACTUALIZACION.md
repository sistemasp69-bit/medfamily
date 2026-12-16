# MedFamily — guía de actualización integral

**Trabajar sobre el proyecto MedFamily existente. No ejecutar el instalador inicial sobre una base con datos.** Usa únicamente datos ficticios durante las pruebas.

## 1. Preparar el código

1. Detén Vite con `Ctrl+C`.
2. Descomprime la carpeta nueva en una ubicación distinta a la versión anterior.
3. Conserva una copia de seguridad del código y del proyecto Supabase antes de modificarlo.
4. Abre la carpeta `MedFamily` en VS Code.
5. Copia `frontend/.env.example` como `frontend/.env` solo si no existe el archivo. Conserva la URL y la clave publicable del proyecto MedFamily correcto. No compartas el archivo `.env`.

## 2. Actualizar Supabase existente

1. Entra a Supabase y comprueba el nombre, Project URL y Project Ref del proyecto MedFamily.
2. SQL Editor → ejecuta `supabase/03_ACTUALIZAR_CLINICA.sql` solo si no está aplicada. Esta migración agrega el esquema clínico.
3. Ejecuta `supabase/04_OPERACION_AUDITORIA_NOTIFICACIONES.sql`. Es aditiva e idempotente; agrega auditoría de accesos, cambios, preferencias de correo y soporte DICOM.
4. Ejecuta `supabase/05_VERIFICAR_COMPLETO.sql` y revisa tablas, RLS, funciones y bucket `mf-clinical`.
5. **No ejecutes `01_INSTALAR_MEDFAMILY.sql`** en un proyecto ya inicializado. Si una consulta falla, detente y revisa el error antes de repetirla.

## 3. Instalar y compilar

Desde PowerShell:

```powershell
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

Abre la URL que muestra Vite. Para iniciar sesión, confirma el correo y configura TOTP MFA. Si el proyecto no está conectado, revisa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.

## 4. Roles

- **Administrador familiar:** gestiona la familia, integrantes, registros, invitaciones y asignaciones.
- **Miembro:** debe aceptar la invitación y la vinculación verificada a su propia ficha; no debe consultar el resto del directorio.
- **Cuidador:** debe aceptar invitación con rol cuidador y recibir asignación explícita; ve recordatorios autorizados, no historial, diagnósticos ni archivos.

Valida permisos con tres cuentas distintas (A administrador, B miembro, C cuidador). No basta con probar desde SQL Editor como administrador.

## 5. Avisos por correo

Para enviar recordatorios cuando el navegador está cerrado, sigue la sección 5 de `README.md`: despliega `supabase/functions/send-reminders`, configura `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `REMINDER_CRON_SECRET`, guarda URL/secreto en Vault y programa `pg_cron` cada minuto. La preferencia individual está desactivada por defecto. Si no configuras ese servicio, solo funcionan avisos locales mientras la vista está abierta.

## 6. Publicar

1. En GitHub Actions → Variables, configura `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (clave publicable/anon únicamente).
2. Settings → Pages → Source: GitHub Actions.
3. Ejecuta el workflow y comprueba el despliegue.
4. Agrega la URL de Pages en Supabase Auth → URL Configuration.
5. Haz `git status` antes de `git add`; confirma que `.env`, `node_modules`, datos reales y secretos no se suban.

Los cambios SQL y Edge Functions se aplican por separado. `git push` publica el frontend, no ejecuta migraciones SQL.

## 7. Pruebas obligatorias

Sigue `PRUEBAS.md` y `PRUEBAS_CLINICAS.md`. No marques requisitos como aceptados hasta probarlos en la URL publicada y el proyecto Supabase correcto. Revisa `ESTADO_REQUERIMIENTOS.md` para conocer las limitaciones DICOM, notificaciones, WCAG, rendimiento, SLA y cumplimiento normativo.
