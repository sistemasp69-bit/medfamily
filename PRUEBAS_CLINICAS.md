# Pruebas manuales pendientes (datos ficticios)

- Crear familia A y B con distintos propietarios; comprobar que ninguna ve la otra.
- Crear cuenta estándar, invitar, aceptar, vincular ficha y aceptar; comprobar que solo ve su ficha, incluso manipulando IDs desde API. Revocar y verificar acceso denegado. Probar sesión AAL1 sin MFA.
- Crear cuidador, aceptar invitación, asignarlo a una ficha; debe ver solo recordatorios, sin diagnósticos, archivos o capacidad de modificación. Revocar asignación y acceso; repetir.
- Crear y editar diagnóstico, alergia, antecedente, cirugía, receta y cita; recargar. Confirmar persistencia y línea temporal.
- Adjuntar PDF/PNG/JPEG, abrir, ajustar zoom/contraste, rechazar formato no admitido y tamaño superior a 50 MB. Probar acceso por URL firmada y expiración, archivo de otra familia denegado.
- Compartir estudio, abrir enlace publicado en sesión privada, contraseña incorrecta/adecuada, esperar expiración.
- Crear cita a más de 48 h y verificar dos recordatorios. Crear receta con tres tomas, marcar realizada; verificar estados. Revisar recordatorios al modificar o suspender (limitación conocida).
- Exportar .ics e importar en calendario; cerrar cita y vincular diagnóstico.
- Guardar historial PDF con fechas, ficha emergencia y leer QR con otro equipo tras publicar. Verificar ausencia de información no autorizada.
- Verificar auditoría de modificación, tiempo de respuesta y cierre de sesión por inactividad. Inspeccionar todas las políticas previas, grants y RPC con Supabase Security Advisor antes de cualquier uso distinto de demo.

SQL de inspección (solo lectura):
```sql
select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename;
select tablename,policyname,cmd,roles,qual,with_check from pg_policies where schemaname in ('public','storage') order by tablename,policyname;
select id,name,public,file_size_limit from storage.buckets where id='mf-clinical';
```
