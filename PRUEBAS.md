# Plan de pruebas de MedFamily

Ejecutar con datos ficticios y cuentas separadas: A (administrador), B (miembro invitado) y C (cuidador o usuario no invitado).

## Compilación y publicación

1. Desde `frontend`, ejecutar `npm ci`, `npm run build` y `npm run dev`.
2. Confirmar que GitHub Actions compila y publica `frontend/dist`.
3. Revisar HTTPS, carga de recursos, login, confirmación de correo, MFA TOTP y recuperación de contraseña.
4. Confirmar que el repositorio no contiene `.env`, claves secretas, tokens, archivos clínicos reales ni información personal.

## Identidad, familias y permisos

1. A registra una cuenta, confirma correo, inicia sesión y configura TOTP. Sin AAL2 no debe leer ni escribir tablas protegidas.
2. A crea dos familias, registra integrantes, edita los campos y desactiva una ficha. Recargar y confirmar persistencia.
3. B y C no invitados no deben consultar familias ni fichas de A, ni siquiera con IDs conocidos desde REST.
4. A invita a B por UUID. B acepta; puede ver su familia compartida, pero no el directorio completo.
5. A propone vincular una ficha a B. B acepta desde su cuenta. B solo puede consultar los datos de su ficha.
6. C acepta invitación como cuidador. A lo asigna a una ficha. C solo puede consultar recordatorios autorizados; no eventos, documentos ni directorio.
7. A revoca la asignación y el acceso de C/B. Verificar que los permisos dejan de funcionar.
8. Repetir pruebas con sesión AAL1 y manipulación de IDs para validar RLS.
9. Dejar el navegador sin interacción 15 minutos y verificar el cierre local de sesión. Probar pestañas múltiples y expiración de token.

## Revisión SQL

1. Ejecutar `supabase/05_VERIFICAR_COMPLETO.sql`.
2. Confirmar RLS habilitado en las tablas `mf_*`.
3. Confirmar que `mf_clinical_events` y `mf_reminders` no tienen políticas anónimas.
4. Confirmar que el bucket `mf-clinical` es privado y el límite es 50 MB.
5. Confirmar que las políticas de recordatorios separan SELECT, INSERT, UPDATE y DELETE, y que `created_by` debe coincidir con `auth.uid()`.
6. Confirmar que `mf_audit` no permite UPDATE/DELETE desde el cliente.

## Evidencias a conservar

- Captura del build exitoso y del workflow Pages.
- Capturas de A, B y C demostrando permisos distintos, sin datos reales.
- Resultado de `05_VERIFICAR_COMPLETO.sql` (ocultar UUID/correos si se comparte).
- Capturas de registros ficticios y línea de tiempo.
- Registro de pruebas de 50 MB, formato rechazado y URL firmada expirada.
- Pruebas de rendimiento con fecha, red, número de usuarios y latencia observada.
- Evidencia de backups, retención y disponibilidad del plan contratado.

No declarar aceptación solo por observar el menú o por obtener respuesta HTTP 200 desde una sesión administradora.
