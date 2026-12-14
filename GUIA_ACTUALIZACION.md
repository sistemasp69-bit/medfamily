# MedFamily — actualización clínica

Prototipo académico. **Solo datos ficticios.** No certificado para uso clínico real.

1. Detener Vite con Ctrl+C. Descomprimir este ZIP en una carpeta diferente de la anterior.
2. En el proyecto Supabase MedFamily existente, abrir SQL Editor y ejecutar **supabase/03_ACTUALIZAR_CLINICA.sql**. No ejecutar 01 nuevamente. La migración usa una transacción y no elimina registros existentes. Si falla, copiar el mensaje y no continuar.
3. Ejecutar INSTALAR_ACTUALIZACION.bat desde la nueva carpeta. Pulsar Enter si el proyecto anterior está en Downloads/MedFamily_Base_GitHub_Supabase/MedFamily. En caso contrario introducir su ruta. Conserva frontend/.env, dependencias, configuración Git y crea respaldo del código. No instala nada en otros proyectos.
4. Abrir la carpeta anterior en VS Code. En PowerShell ejecutar `cd frontend` y `npm.cmd run dev`. Abrir la URL indicada. Iniciar sesión y validar MFA. Seleccionar una familia y luego Centro médico.
5. Probar con los casos de PRUEBAS_CLINICAS.md. No confundir que el menú aparezca con que el sistema esté verificado.

## Roles
- Propietario administrador: gestiona fichas, módulos clínicos y asignación explícita de cuidadores.
- Miembro: debe aceptar invitación y vinculación verificada a su propia ficha; únicamente puede acceder a los eventos de su ficha según las políticas nuevas.
- Cuidador: debe aceptar invitación y recibir asignación de ficha por UUID; solo ve recordatorios genéricos de sus fichas asignadas, no estudios ni historiales. La vista agrupa todas sus fichas autorizadas.

Las políticas y funciones antiguas del proyecto real deben inspeccionarse antes de considerar seguro el sistema. La migración protege las tablas nuevas mediante RLS y MFA AAL2. No modifica las funciones antiguas de invitación.

## Publicación (después de pruebas)
La configuración GitHub Pages existente se conserva. Usar repositorio institucional con acceso de colaborador. En Settings > Secrets and variables > Actions > Variables crear VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (solo publicable). Pages > Source > GitHub Actions. Agregar URL publicada a Auth > URL Configuration de Supabase. No publicar .env ni claves secretas. Los cambios SQL no se sincronizan por git push: aplicar scripts en Supabase por separado.

## Limitaciones actuales
- Carga prefirmada PDF/PNG/JPEG, sin DICOM ni conversión automática. Probar tamaños grandes y límites del proyecto.
- Enlaces temporales de 10 minutos: URL firmada cifrada con AES-GCM y contraseña aleatoria. El enlace directo, una vez desbloqueado, funciona hasta expiración. No hay revocación individual antes del vencimiento. Solo funciona para receptores externos tras publicar el sitio.
- Recordatorios 48/24 h y de tomas guardados al crear registros. Editar una cita o suspender tratamiento todavía requiere revisar recordatorios existentes. Avisos del navegador solo mientras la vista permanece abierta; falta servicio de notificación en segundo plano/correo.
- Reportes por impresión a PDF. QR local apunta a ficha autenticada; requiere URL pública para acceder desde otro equipo. La ficha no garantiza una página cuando hay muchos registros.
- Auditoría de INSERT/UPDATE/DELETE de eventos, no de todas las consultas y descargas. No puede editarse desde roles de la aplicación. Falta auditoría integral.
- No hay pruebas de integración contra el Supabase real; solo comprobación TypeScript. No certifica HIPAA/RGPD, SLA, TLS 1.3 exclusivo, backups de 30 días, rendimiento, WCAG o escalado.
