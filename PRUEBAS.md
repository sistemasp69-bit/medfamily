# Pruebas iniciales (pendientes de ejecución remota)
Usar exclusivamente cuentas y perfiles de prueba. Crear A (propietario), B (miembro invitado) y C (cuidador o cuenta no invitada).

1. A: registro, confirmación, contraseña, login, MFA TOTP; sin MFA ninguna tabla de negocio puede leerse o escribirse desde la API.
2. A: crear dos familias; registrar un integrante en cada una; editar todos los campos; desactivar uno; recargar y verificar persistencia y separación.
3. B/C: sin invitación, no ven las familias de A ni pueden consultar miembros por UUID conocido. No pueden invitar ni revocar accesos de A.
4. A invita B por UUID. B ve la invitación y la acepta; B ve el grupo, pero no el directorio completo. C no puede aceptar la invitación ajena.
5. A propone vincular una ficha a B. B confirma. C no puede aceptar o revocar el vínculo ajeno. Una ficha no puede vincularse a un integrante de otra familia.
6. A revoca el acceso a B. B pierde acceso al grupo; el vínculo se marca revocado. Reinvitar B no debe reactivar vínculos anteriores.
7. A invita C como cuidador. C ve solo el grupo, no el directorio; no hay aún módulo de recordatorios.
8. Comprobar RLS y RPC en SQL Editor con 02_VERIFICAR.sql. El SQL Editor usa privilegios administrativos; las pruebas de aislamiento deben hacerse con JWT de cuentas de prueba, no solamente desde el editor.
9. Recuperación: solicitar enlace, confirmar que redirige a la URL completa de Pages, cambiar contraseña y volver a autenticarse con MFA.
10. Inactividad: dejar pestaña abierta 15 minutos sin interacción y comprobar cierre. Probar también pestañas múltiples y expiración de tokens antes de considerar RNF-03 completo.
11. Publicación: npm ci y npm run build, Actions, HTTPS, carga de assets bajo /medfamily/, inicio de sesión y persistencia desde Pages. Revisar que dist y el repositorio no contengan claves secretas ni información personal.

TypeScript: comprobado sin errores mediante node node_modules/typescript/bin/tsc --noEmit. Vite: sin comprobación completa por binarios Windows del ZIP original en entorno Linux. Pruebas SQL, seguridad efectiva y navegación real: pendientes del nuevo proyecto Supabase.
