# Matriz RF/RNF — versión clínica

Estados: código = implementado en prototipo, pendiente de pruebas reales; parcial = falta parte del criterio; pendiente = no implementado o no verificado.

| ID | Requisito | Estado |
|---|---|---|
| RF-01 | Registro y MFA | Código previo |
| RF-02 | Fichas familiares | Código previo |
| RF-03 | Roles | Código nuevo y previo; revisar políticas antiguas |
| RF-04 | Diagnósticos | Código |
| RF-05 | Alergias, antecedentes, cirugías | Código |
| RF-06 | Línea de tiempo | Código; incluye citas, estudios, recetas y diagnósticos |
| RF-07 | Estudios y metadatos | Código |
| RF-08 | Visor | Parcial: PDF/PNG/JPEG, zoom y contraste en imágenes; DICOM pendiente |
| RF-09 | Compartición | Código: enlace cifrado, contraseña, vencimiento; probar publicado |
| RF-10 | Recetas | Código: carga y transcripción manual |
| RF-11 | Adherencia | Parcial: agenda y avisos en pantalla abierta; segundo plano pendiente |
| RF-12 | Fin de tratamiento | Parcial: estados y motivos; sincronización de recordatorios pendiente |
| RF-13 | Citas | Código |
| RF-14 | Alertas 48/24 h | Parcial: programación, no entrega en segundo plano |
| RF-15 | Calendario | Código: ICS |
| RF-16 | Cierre/vínculo | Código: estado y vínculo a un registro |
| RF-17 | Emergencia PDF QR | Parcial: impresión PDF, QR con acceso autenticado; falta garantizar una página |
| RF-18 | Historial PDF | Código: impresión PDF por fechas |
| RNF-01 | Cifrado | Parcial: HTTPS de proveedores; verificar TLS 1.3 y AES-256 en reposo |
| RNF-02 | Privacidad | Parcial: RLS, MFA, metadatos clínicos separados; falta validación normativa |
| RNF-03 | Inactividad 15 min | Código previo en navegador; falta comprobar servidor |
| RNF-04 | Menos de 1.5 s | Pendiente mediciones |
| RNF-05 | Archivos hasta 50 MB | Parcial: URL prefirmada y límite; falta medir y comprobar proveedor |
| RNF-06 | SLA y respaldo | Pendiente; depende del plan |
| RNF-07 | Responsive WCAG AA | Parcial: CSS adaptable; falta auditoría WCAG |
| RNF-08 | API OpenAPI | Parcial: API REST Supabase; falta documento OpenAPI específico |
| RNF-09 | Backend stateless | Parcial: servicios gestionados; falta prueba de escalamiento |
| RNF-10 | Auditoría | Parcial: escritura de eventos, no todas las lecturas |
