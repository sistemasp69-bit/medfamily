# Pruebas clínicas funcionales — datos ficticios

## Registros y línea de tiempo

- Crear, editar y consultar diagnóstico con fecha, médico, institución, especialidad, condición y observaciones.
- Registrar alergias con tipo, gravedad y reacción; antecedentes personales/familiares y cirugías.
- Crear estudios con tipo, zona anatómica, médico solicitante y archivo.
- Crear recetas con principio activo, nombre comercial, dosis, vía, frecuencia, duración y estado.
- Crear citas con especialidad, centro, profesional, dirección/enlace, costo, motivo y estado.
- Recargar y comprobar orden cronológico y persistencia.
- Confirmar que los vínculos entre cita y resultado solo aceptan eventos del mismo integrante.

## Archivos y compartición

- Subir PDF, PNG y JPEG; abrir y descargar con URL temporal.
- Subir DICOM sin compresión, monocromático, un fotograma y Little Endian; comprobar zoom, contraste y dimensiones.
- Probar DICOM comprimido, multiframe o color: el visor debe mostrar un mensaje de incompatibilidad, no una imagen errónea.
- Rechazar formatos no permitidos y archivos superiores a 50 MB.
- Compartir un estudio; probar contraseña incorrecta/correcta y expiración de 10 minutos. Enviar enlace y contraseña por canales separados.
- Verificar que una cuenta sin permiso no puede leer el objeto ni generar URL firmada.

## Recetas, citas y recordatorios

- Crear cita con más de 48 horas de anticipación; verificar recordatorios 48 y 24 horas antes.
- Editar la fecha de la cita y comprobar que los recordatorios pendientes se regeneran.
- Marcar cita como cancelada o concluida; verificar que no queden avisos futuros pendientes.
- Crear receta con primera toma, número de tomas e intervalo; verificar la agenda.
- Editar receta y cambiar estado a completado/suspendido; verificar eliminación de recordatorios futuros no realizados.
- Marcar recordatorio realizado y comprobar persistencia.
- Activar avisos del navegador; recordar que solo funcionan mientras la vista permanece abierta.
- Activar preferencia de correo y comprobar envío únicamente después de desplegar Edge Function, configurar Resend y cron. El correo no debe contener datos clínicos.

## Reportes y calendario

- Exportar cita `.ics` e importarla en Google Calendar u Outlook.
- Exportar historial con y sin rango de fechas.
- Imprimir ficha de emergencia: verificar una página A4, grupo sanguíneo, contacto, alergias, medicación activa/permanente, afecciones crónicas y QR.
- Escanear QR desde otro dispositivo; confirmar que abre la ficha solo después de iniciar sesión y verificar permisos.

## Auditoría

- Crear/editar/desactivar ficha; comprobar acciones `PROFILE_*`.
- Crear/editar/eliminar evento y recordatorio; comprobar auditoría.
- Abrir historial, visualizar/compartir estudio, abrir recordatorios y exportar reportes; comprobar eventos de acceso.
- Revisar auditoría desde la cuenta administradora propietaria.
- Intentar modificar o eliminar filas de auditoría desde el cliente; debe ser rechazado.

## Limitaciones que no deben ocultarse

- El visor DICOM incluido es básico y no sustituye un visor radiológico certificado.
- Correo depende de Resend, dominio verificado, secretos y cron.
- PDF/impresión depende del navegador y del diálogo de impresión.
- Auditoría no registra toda lectura SQL ni acciones realizadas fuera de la aplicación.
- La aceptación clínica real requiere evaluación profesional de seguridad, privacidad, normativa y continuidad operativa.
