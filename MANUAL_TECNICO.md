# Manual técnico — MedFamily

## 1. Arquitectura

- React 19 + TypeScript + Vite para la SPA.
- Supabase Auth para identidad y TOTP MFA.
- PostgreSQL con RLS para aislamiento por familia, rol y ficha.
- Supabase Storage privado para documentos.
- Supabase Edge Function `send-reminders` para correo programado.
- GitHub Actions + GitHub Pages para construir y publicar el frontend.
- `docs/openapi.yaml` documenta recursos REST/RPC de referencia.

El backend Express del directorio `backend` es una demostración de API protegida por JWT; la SPA actual consume Supabase directamente y no depende de desplegar Express.

## 2. Estructura

```text
MedFamily/
├── .github/workflows/pages.yml
├── frontend/
│   ├── src/main.tsx
│   ├── src/Clinical.tsx
│   ├── src/MemberLinks.tsx
│   ├── src/Share.tsx
│   ├── src/dicom.ts
│   ├── src/supabase.ts
│   ├── .env.example
│   └── package.json
├── supabase/
│   ├── 01_INSTALAR_MEDFAMILY.sql
│   ├── 02_VERIFICAR.sql
│   ├── 03_ACTUALIZAR_CLINICA.sql
│   ├── 04_OPERACION_AUDITORIA_NOTIFICACIONES.sql
│   ├── 05_VERIFICAR_COMPLETO.sql
│   ├── config.toml
│   └── functions/send-reminders/index.ts
├── docs/openapi.yaml
├── ESTADO_REQUERIMIENTOS.md
├── PRUEBAS.md
└── PRUEBAS_CLINICAS.md
```

## 3. Variables y secretos

### Frontend (públicas)

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (Publishable key o legacy anon)

### Edge Function (solo servidor)

- `SUPABASE_URL` (runtime Supabase)
- `SUPABASE_SERVICE_ROLE_KEY` (runtime Supabase; nunca exponer)
- `REMINDER_CRON_SECRET`
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL`

No guardar secretos de servidor en `frontend/.env`, variables `VITE_*`, GitHub Pages ni código cliente.

## 4. Migraciones

- `01_INSTALAR_MEDFAMILY.sql`: esquema base, solo proyecto vacío.
- `03_ACTUALIZAR_CLINICA.sql`: esquema clínico para una instalación base existente.
- `04_OPERACION_AUDITORIA_NOTIFICACIONES.sql`: preferencias de correo, campos de notificación, políticas RLS separadas, triggers de auditoría, RPC de registro de accesos y MIME DICOM.
- `05_VERIFICAR_COMPLETO.sql`: inspección de estructura, políticas, funciones y bucket.

Las migraciones no se ejecutan con GitHub Actions. Se aplican manualmente al proyecto MedFamily correcto. Nunca ejecutar 01 en una base con datos.

## 5. Seguridad

- El frontend requiere MFA AAL2 para las operaciones protegidas.
- RLS limita familias, fichas, eventos, recordatorios y almacenamiento.
- Miembro necesita invitación y vinculación aceptada.
- Cuidador necesita invitación activa y asignación explícita; su política solo habilita lectura de recordatorios.
- El bucket `mf-clinical` es privado, con URLs temporales y límite de 50 MB.
- Los enlaces externos cifran la URL firmada en el navegador con AES-GCM; la contraseña se deriva con PBKDF2. La URL firmada expira en 10 minutos.
- `mf_audit` es append-only para el cliente y registra cambios y accesos seleccionados.
- El cierre por inactividad de 15 minutos es local al navegador, no una política server-side.

## 6. Visor DICOM

`frontend/src/dicom.ts` decodifica DICOM clásico sin compresión, Explicit/Implicit VR Little Endian, monocromático, un fotograma, Bits Allocated de 8 o 16. Rechaza transfer syntaxes comprimidas, imágenes a color, multiframe y secuencias indefinidas. No es un PACS ni un visor de diagnóstico.

## 7. Correo programado

La función `send-reminders` valida `REMINDER_CRON_SECRET`, busca recordatorios vencidos, comprueba preferencia individual y envía un mensaje genérico mediante Resend. No incluye nombre de diagnóstico, fármaco ni detalles clínicos. Utiliza compare-and-set de intentos para reducir envíos duplicados. Configura `pg_cron`, `pg_net` y Vault según `README.md`.

## 8. Compilar y desplegar

En Windows PowerShell:

```powershell
.\VERIFICAR_MEDFAMILY.ps1
```

O manualmente:

```powershell
cd frontend
npm.cmd ci
npm.cmd run build
npm.cmd run dev
```

GitHub Actions ejecuta `npm ci` y `npm run build`, luego publica `frontend/dist`. SQL y Edge Functions se despliegan por separado.

## 9. Monitoreo y pruebas

- Revisar `PRUEBAS.md` y `PRUEBAS_CLINICAS.md`.
- Revisar ejecuciones de GitHub Actions.
- Revisar logs de Edge Functions, historial de Cron y Resend.
- Ejecutar `05_VERIFICAR_COMPLETO.sql` tras migraciones.
- Probar RLS con usuarios independientes y JWT AAL1/AAL2.
- Medir tiempos de respuesta, carga de 50 MB, disponibilidad y backups en el plan real.

## 10. Restricciones de aceptación

No declarar cumplimiento de HIPAA/RGPD, WCAG 2.1 AA, TLS 1.3 exclusivo, SLA 99.5 %, backups de 30 días, rendimiento menor a 1.5 s ni escalabilidad sin evidencia del proveedor y pruebas externas. La aplicación es una base académica hasta completar esas validaciones.
