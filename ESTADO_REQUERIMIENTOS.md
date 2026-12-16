# Matriz de cumplimiento RF/RNF — MedFamily

**Versión:** actualización clínica y operativa.
**Criterio:** “Código implementado” significa que existe una ruta de código o configuración en este repositorio; no significa que el requisito esté aceptado en el proyecto remoto. Los requisitos que dependen de Supabase, correo, plan contratado o validación normativa permanecen pendientes de prueba o configuración.

## Requerimientos funcionales

| ID | Requisito | Estado del proyecto | Observación / validación pendiente |
|---|---|---|---|
| RF-01 | Registro y autenticación con MFA | Código implementado | Supabase Auth, TOTP y control AAL2. Probar confirmación de correo, recuperación y MFA en el proyecto real. |
| RF-02 | Perfiles familiares | Código implementado | Alta, edición y desactivación lógica; incluye sexo biológico, donación, identificación y contacto. |
| RF-03 | Roles y permisos | Código implementado | Administrador, miembro vinculado y cuidador asignado; verificar aislamiento con cuentas independientes y JWT AAL2. |
| RF-04 | Diagnósticos | Código implementado | Formulario clínico con médico, institución, especialidad, condición y observaciones. |
| RF-05 | Alergias y antecedentes | Código implementado | Alergias, antecedentes personales/familiares y cirugías. |
| RF-06 | Línea de tiempo | Código implementado | Eventos ordenados por fecha. |
| RF-07 | Carga y clasificación de estudios | Código implementado | Metadatos por integrante y carga directa prefirmada al bucket privado. |
| RF-08 | Visor multiformato / DICOM | Parcial | PDF, PNG y JPEG; visor DICOM ligero para imágenes monocromáticas sin compresión, un solo fotograma y Little Endian. No procesa DICOM comprimido, multiframe ni color. |
| RF-09 | Compartición segura | Código implementado | URL firmada de 10 minutos cifrada con AES-GCM y contraseña aleatoria derivada con PBKDF2. El enlace directo desbloqueado vence con la URL firmada. |
| RF-10 | Digitalización y transcripción de recetas | Código implementado | Permite adjuntar PDF/imagen y transcribir campos manualmente; no incorpora OCR automático. |
| RF-11 | Recordatorios de tomas | Parcial con integración preparada | Avisos del navegador mientras la vista está abierta. Correo programado mediante Edge Function + Resend, pendiente de desplegar y configurar. |
| RF-12 | Fin de tratamiento | Código implementado | Estados activo, completado, suspendido y crónico/permanente; al completar/suspender se eliminan recordatorios futuros no realizados. Probar en Supabase. |
| RF-13 | Agendamiento de citas | Código implementado | Especialidad, centro, profesional, dirección/enlace, costo y motivo. |
| RF-14 | Alertas 48/24 horas | Parcial con integración preparada | Se programan recordatorios 48 y 24 horas antes cuando aún están en el futuro; correo requiere cron, Edge Function y Resend. |
| RF-15 | Calendario externo | Código implementado | Descarga de archivo `.ics`; validar importación en Google Calendar/Outlook. |
| RF-16 | Cierre y vinculación de cita | Código implementado | Estado de cita y vínculo con diagnóstico, receta o estudio del mismo integrante. |
| RF-17 | Ficha de emergencia PDF + QR | Código implementado | Diseño compacto de una página, con grupo sanguíneo, contacto, alergias, medicación, afecciones crónicas y QR autenticado. Confirmar impresión en navegador real. |
| RF-18 | Exportación de historial PDF | Código implementado | Filtrado por fechas e impresión/guardado como PDF desde el navegador. |

## Requerimientos no funcionales

| ID | Requisito | Estado | Observación / validación pendiente |
|---|---|---|---|
| RNF-01 | Cifrado en tránsito y reposo | Dependiente del proveedor | HTTPS/TLS y cifrado del almacenamiento dependen de la configuración y garantías vigentes de Supabase. No se certifica TLS 1.3 exclusivo ni AES-256 desde el código. |
| RNF-02 | Privacidad de datos de salud | Parcial | MFA, RLS, bucket privado y separación de roles. No existe certificación HIPAA/RGPD ni evaluación legal local. No cargar historias clínicas reales hasta aprobar seguridad y cumplimiento. |
| RNF-03 | Cierre tras 15 min de inactividad | Código parcial | Cierre local de sesión tras 15 min sin interacción; no equivale a un límite de inactividad impuesto en el servidor. |
| RNF-04 | Respuesta inferior a 1.5 s | Pendiente de medición | Requiere mediciones en Supabase real, con datos y red representativos. |
| RNF-05 | Carga multimedia de hasta 50 MB | Código implementado | URLs de carga prefirmadas, bucket privado y límite de 50 MB. Ejecutar pruebas con archivos reales de prueba. |
| RNF-06 | Disponibilidad 99.5 % y respaldos 30 días | Dependiente del plan | Confirmar SLA, backups y retención del proyecto/plan contratado. |
| RNF-07 | Responsive y WCAG 2.1 AA | Parcial | CSS adaptable y foco visible en módulos clínicos; falta auditoría completa de contraste, teclado, lector de pantalla y WCAG AA. |
| RNF-08 | API documentada OpenAPI 3.0 | Parcial | Se incluye especificación de referencia para rutas REST/RPC utilizadas. Verificar y ajustar contra el esquema real de Supabase. |
| RNF-09 | Backend stateless / escalabilidad | Parcial | Frontend consume Supabase directamente; no mantiene sesiones en servidor propio. La capacidad de escalar depende del proveedor y del plan. |
| RNF-10 | Auditoría de cambios y accesos | Parcial ampliado | Triggers de perfiles, eventos, recordatorios y asignaciones; RPC registra consultas clínicas, recordatorios, estudios, comparticiones y exportaciones. No cubre cada lectura SQL posible ni auditoría de plataforma. |

## Condiciones para declarar la entrega aceptada

1. Aplicar `03_ACTUALIZAR_CLINICA.sql` si aún no se aplicó y luego `04_OPERACION_AUDITORIA_NOTIFICACIONES.sql` en el proyecto MedFamily correcto.
2. Ejecutar `05_VERIFICAR_COMPLETO.sql` y probar RLS con cuentas A (administrador), B (miembro) y C (cuidador).
3. Ejecutar `npm ci` y `npm run build` desde `frontend`; desplegar Pages y probar login, MFA y los módulos publicados.
4. Para correo: desplegar `send-reminders`, configurar secretos de Resend y cron. La preferencia de correo está desactivada por defecto.
5. Revisar las limitaciones DICOM, WCAG, rendimiento, disponibilidad, backups y cumplimiento normativo indicadas arriba.

**No usar con datos médicos reales** hasta completar las validaciones de seguridad, privacidad, respaldo, disponibilidad y cumplimiento legal.
