# Manual de usuario — MedFamily

## 1. Crear cuenta e ingresar

1. Abre la dirección web publicada de MedFamily.
2. Selecciona **Crear cuenta**, registra correo y contraseña y confirma el mensaje recibido.
3. En el primer ingreso configura el segundo factor TOTP con una aplicación autenticadora. Guarda los códigos de recuperación en un lugar privado.
4. En los siguientes ingresos, completa el código MFA. Las funciones protegidas requieren MFA.
5. Si olvidaste la contraseña, usa **Olvidé mi contraseña** y sigue el enlace del correo.

## 2. Crear una familia

1. En el panel principal, crea un grupo familiar y asigna un nombre.
2. Selecciona el grupo activo desde el selector.
3. En **Integrantes**, registra nombre, parentesco, fecha de nacimiento, grupo sanguíneo, sexo biológico, donación de órganos, identificación y contacto de emergencia.
4. Para modificar una ficha, selecciona editar y guarda los cambios.
5. Para retirar una ficha del uso diario, usa desactivar. No se elimina el historial asociado.

## 3. Invitar a otros usuarios

1. Pide a la otra persona que cree y confirme su cuenta MedFamily.
2. La persona puede copiar su UUID de cuenta desde la sección de permisos.
3. El administrador elige el rol y envía la invitación con ese UUID.
4. La otra cuenta ingresa y acepta la invitación.
5. Para que un miembro vea su historial personal, el administrador propone además una vinculación a una ficha. El titular debe aceptarla desde su cuenta.
6. Para un cuidador, el administrador asigna el UUID a una ficha. El cuidador debe tener una invitación activa con rol cuidador.

**Privacidad:** el miembro vinculado solo consulta su propia ficha. El cuidador solo ve recordatorios de fichas que le fueron asignadas; no puede abrir diagnósticos, archivos o historial clínico.

## 4. Centro médico familiar

1. Abre **Centro médico** y selecciona al integrante.
2. Elige el tipo de registro: diagnóstico, alergia, antecedente, cirugía, estudio, receta o cita.
3. Completa fecha, título y los campos que correspondan.
4. En estudios y recetas puedes adjuntar PDF, PNG, JPEG o DICOM permitido (hasta 50 MB).
5. Guarda. Los registros se muestran en la línea de tiempo.
6. Para editar, usa el botón **Editar** del registro y guarda los cambios.

### Visor de estudios

- PDF se abre en un visor integrado.
- PNG/JPEG permiten zoom y ajuste de contraste.
- DICOM permite visualizar archivos monocromáticos sin compresión, de un fotograma y Little Endian. Si el archivo usa compresión, color o varios fotogramas, el sistema informa que no es compatible.
- El visor DICOM es de apoyo académico y no reemplaza un visor radiológico profesional.

### Compartir un estudio

1. Selecciona **Compartir 10 min**.
2. Copia el enlace y la contraseña.
3. Envía el enlace y la contraseña por canales diferentes.
4. El receptor abre el enlace y escribe la contraseña.
5. El acceso expira con la URL firmada a los 10 minutos. Si expira, genera otro enlace.

### Recetas y recordatorios

1. Al registrar una receta, completa principio activo, dosis, vía, frecuencia y duración.
2. Para programar avisos, ingresa la fecha/hora de primera toma, número de tomas e intervalo en horas.
3. Marca cada recordatorio como realizado cuando corresponda.
4. Al completar o suspender un tratamiento se eliminan los recordatorios futuros que aún no se han realizado.
5. Los avisos del navegador funcionan mientras la vista de recordatorios permanezca abierta.
6. Para correo, activa **Enviar recordatorios a mi correo electrónico**. Esta función solo opera después de que el administrador técnico configure Resend, la Edge Function y el cron.

### Citas

1. Registra especialidad, centro de salud, profesional, dirección/enlace, costo y motivo.
2. El sistema programa avisos 48 y 24 horas antes si todavía son futuros.
3. Exporta la cita como `.ics` para importarla en un calendario.
4. Al concluir la cita, cambia su estado y vincula el diagnóstico, receta o estudio relacionado.
5. Si cancelas o concluyes la cita, se eliminan sus recordatorios futuros pendientes.

## 5. Reportes

- En **Reportes**, selecciona el rango de fechas para exportar el historial.
- Usa **Imprimir historial / guardar PDF** y selecciona Guardar como PDF en el diálogo del navegador.
- Usa **Ficha de emergencia (una página)** para imprimir grupo sanguíneo, contacto, alergias, medicación, afecciones crónicas y código QR.
- El QR dirige a la ficha autenticada; no contiene los datos clínicos en sí. El usuario debe iniciar sesión y tener permisos.

## 6. Recordatorios y auditoría

- En **Recordatorios** puedes activar avisos del navegador y, si está configurado, correo.
- En **Auditoría** (solo administrador) revisa consultas, exportaciones y cambios registrados.
- Los registros de auditoría no se pueden modificar desde la aplicación.

## 7. Buenas prácticas

- Usa contraseñas únicas y MFA.
- No compartas el código TOTP ni claves de Supabase.
- Comparte enlaces de estudios solo con el profesional correspondiente y envía la contraseña por otro canal.
- Cierra sesión en equipos compartidos.
- Usa datos ficticios hasta que el sistema tenga aprobación de seguridad, privacidad y cumplimiento legal.
