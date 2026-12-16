# MedFamily — sistema web familiar

Aplicación React + TypeScript + Supabase para gestión familiar, roles, historial clínico, estudios, recetas, citas, recordatorios y reportes. El repositorio contiene el frontend, migraciones SQL, función Edge para avisos por correo y especificación OpenAPI de referencia.

> **Uso académico / demostrativo.** No cargar historias clínicas reales hasta completar la evaluación de seguridad, privacidad, cumplimiento legal, disponibilidad, copias de respaldo y pruebas con el proyecto Supabase real. Este código no constituye certificación HIPAA/RGPD ni una garantía de SLA.

## 1. Componentes

- **Frontend:** React 19, TypeScript y Vite; despliegue estático con GitHub Pages.
- **Identidad:** Supabase Auth, correo/contraseña y TOTP MFA (AAL2).
- **Datos:** PostgreSQL y Row Level Security (RLS).
- **Archivos:** bucket privado `mf-clinical`, carga directa mediante URL prefirmada, límite 50 MB.
- **Roles:** administrador familiar, miembro con ficha vinculada y cuidador asignado a una ficha.
- **Clínica:** diagnósticos, alergias, antecedentes, cirugías, estudios, recetas, citas, línea de tiempo, reportes y recordatorios.
- **DICOM:** visor básico para imágenes monocromáticas, sin compresión, un fotograma y transferencia Little Endian. No admite todos los perfiles DICOM ni sustituye un visor radiológico clínico.
- **Correo:** función Supabase Edge `send-reminders` + Resend + ejecución programada. Requiere configurar secretos y cron; la opción del usuario viene desactivada.
- **Auditoría:** triggers y RPC para cambios y accesos seleccionados; registros visibles solo para el administrador propietario.

## 2. SQL — identificar la base correcta

**No ejecutes el instalador inicial sobre una base que ya tenga familias, usuarios o datos.** El archivo `01_INSTALAR_MEDFAMILY.sql` es exclusivamente para un proyecto Supabase nuevo y vacío.

### Proyecto Supabase existente (caso habitual)

1. Confirma que estás en el proyecto llamado MedFamily y que el Project URL coincide con `frontend/.env`.
2. En SQL Editor ejecuta `supabase/03_ACTUALIZAR_CLINICA.sql` solo si todavía no está aplicada.
3. Ejecuta `supabase/04_OPERACION_AUDITORIA_NOTIFICACIONES.sql` para añadir preferencias de correo, auditoría de accesos, cambios y soporte DICOM.
4. Ejecuta `supabase/05_VERIFICAR_COMPLETO.sql` y revisa que las tablas, políticas, funciones y bucket estén presentes.
5. No ejecutes `01_INSTALAR_MEDFAMILY.sql` en esta base. `02_VERIFICAR.sql` sirve para revisar la instalación inicial.

### Proyecto completamente nuevo

1. Crear un proyecto Supabase exclusivo para MedFamily.
2. Ejecutar una sola vez `01_INSTALAR_MEDFAMILY.sql`.
3. Ejecutar `03_ACTUALIZAR_CLINICA.sql` y luego `04_OPERACION_AUDITORIA_NOTIFICACIONES.sql`.
4. Ejecutar `05_VERIFICAR_COMPLETO.sql`.

Si cualquier migración devuelve un error, detenerse y conservar el mensaje completo. No ejecutar scripts de otros proyectos.

## 3. Variables de entorno

En `frontend`, copia `.env.example` a `.env` y configura:

```env
VITE_SUPABASE_URL=https://TU_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=TU_CLAVE_PUBLICABLE
```

Usa únicamente la Publishable key (`sb_publishable_...`) o la clave legacy `anon`. Nunca uses `sb_secret_`, `service_role`, contraseña de PostgreSQL ni `RESEND_API_KEY` en el frontend. No subas `.env` a GitHub.

## 4. Ejecutar localmente en Windows

Requisitos: Node.js 22 LTS, npm y Git.

```powershell
cd frontend
Copy-Item .env.example .env
# Edita .env con el Project URL y la clave publicable
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

Abre la URL local que indique Vite (por defecto `http://127.0.0.1:5173`). Habilita confirmación de correo y TOTP MFA en Supabase Auth. Configura la URL local en Authentication → URL Configuration mientras haces las pruebas.

## 5. Correo de recordatorios (opcional, requiere configuración externa)

El navegador puede mostrar avisos mientras la vista está abierta. Para correo cuando la página está cerrada:

1. Crea/verifica un dominio de envío en Resend y obtén `RESEND_API_KEY`.
2. Instala Supabase CLI y enlaza el proyecto correcto:

```powershell
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
```

3. Genera una clave aleatoria larga para `REMINDER_CRON_SECRET` y configura los secretos (nunca en `frontend/.env`):

```powershell
npx supabase secrets set REMINDER_CRON_SECRET=TU_SECRETO_LARGO RESEND_API_KEY=re_xxxxx RESEND_FROM_EMAIL="MedFamily <avisos@tu-dominio-verificado.com>"
npx supabase functions deploy send-reminders --no-verify-jwt
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` se proporcionan al runtime de Edge Functions de Supabase. La función valida `REMINDER_CRON_SECRET` y envía un correo genérico sin datos clínicos. El usuario debe activar “Enviar recordatorios a mi correo” en el panel Recordatorios.

4. En Supabase Database → Extensions, habilita `pg_cron`, `pg_net` y `vault` si están disponibles en tu proyecto. En SQL Editor guarda la URL y el mismo secreto en Vault (no pegues la clave de Resend aquí):

```sql
select vault.create_secret('https://TU_PROJECT_REF.supabase.co', 'medfamily_supabase_url');
select vault.create_secret('EL_MISMO_REMINDER_CRON_SECRET', 'medfamily_reminder_cron_secret');
```

5. Programa la ejecución cada minuto. Si ya existe un trabajo con ese nombre, primero elimínalo desde Cron Jobs o ejecuta `select cron.unschedule(jobid) from cron.job where jobname='medfamily-send-reminders';`.

```sql
select cron.schedule(
  'medfamily-send-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'medfamily_supabase_url') || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'medfamily_reminder_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
```

La disponibilidad de extensiones/cron depende del plan y la configuración de Supabase. Comprueba el historial de Cron y las ejecuciones de la función. Los correos se envían solo a la cuenta que creó el recordatorio y solo si activó la preferencia. Los recordatorios antiguos sin `created_by` no se envían por correo.

## 6. GitHub Pages

El workflow `.github/workflows/pages.yml` compila y publica `frontend/dist` al hacer push a `main`.

1. En GitHub → Settings → Secrets and variables → Actions → Variables, crea `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con valores públicos.
2. En Settings → Pages, selecciona GitHub Actions.
3. Revisa que el workflow `Publicar MedFamily` termine correctamente.
4. Copia la URL publicada y agrégala en Supabase Authentication → URL Configuration como Site URL y Redirect URL.

Para actualizar:

```powershell
git status
git add .
git commit -m "Actualizar MedFamily"
git push
```

Los cambios SQL y Edge Functions no se despliegan con `git push`; se aplican/despliegan por separado siguiendo las secciones anteriores.

## 7. Pruebas y documentación

- `MANUAL_USUARIO.md`: instrucciones de uso por rol y módulo.
- `MANUAL_TECNICO.md`: arquitectura, migraciones, seguridad, despliegue y monitoreo.
- `ESTADO_REQUERIMIENTOS.md`: matriz RF-01…RF-18 y RNF-01…RNF-10 con limitaciones reales.
- `PRUEBAS.md`: autenticación, roles, aislamiento y publicación.
- `PRUEBAS_CLINICAS.md`: pruebas de los módulos clínicos, DICOM, correo y auditoría.
- `GUIA_ACTUALIZACION.md`: actualización segura de una base existente.
- `docs/openapi.yaml`: OpenAPI 3.0 de referencia para REST/RPC.
- `supabase/05_VERIFICAR_COMPLETO.sql`: inspección de tablas, políticas, funciones y bucket.

## 8. Límites conocidos

- DICOM no significa compatibilidad universal: el visor incluido no admite imágenes comprimidas, multiframe, color ni secuencias de longitud indefinida.
- La notificación por correo necesita Resend, dominio verificado, Edge Function, secretos y Cron. No queda activa solo por compilar el frontend.
- El cierre de inactividad se aplica en el cliente; no reemplaza una política de expiración de sesión del servidor.
- Rendimiento, SLA, backups, cifrado del proveedor, WCAG AA, escalabilidad y cumplimiento legal requieren evidencias externas.
- No usar para diagnóstico, tratamiento ni almacenamiento de historias clínicas reales hasta completar una auditoría profesional y los requisitos regulatorios aplicables.
