# MedFamily V8.1 — Archivos por registro y navegación de administración

Base: V8 publicada en GitHub (migración 09). No se sustituyen los `.env` ni se eliminan cuentas, familias, expedientes o archivos antiguos.

## Instalación incremental

1. En la raíz de MedFamily: `git status`, `git pull --ff-only origin main`.
2. Descarga el PATCH y comprueba `git apply --check "$env:USERPROFILE\Downloads\MedFamily_V81_Clinica_Familias.patch"`. Si no aparece ningún error, ejecuta `git apply "$env:USERPROFILE\Downloads\MedFamily_V81_Clinica_Familias.patch"`.
3. Desde la raíz, copia el SQL nuevo al portapapeles: `Get-Content ".\supabase\10_ADJUNTOS_Y_GESTION_FAMILIAR.sql" -Raw | Set-Clipboard`.
4. Ejecuta ese SQL en el SQL Editor del proyecto MedFamily. Solo se aplica 10; no se vuelven a ejecutar las migraciones anteriores.
5. `cd frontend`, `npm.cmd ci`, `npm.cmd run build`, `npm.cmd run dev`.
6. Prueba con datos ficticios. Después detén Vite, vuelve a la raíz, comprueba que el .env está ignorado, y sube: `git add -A`, `git commit -m "MedFamily V8.1 - Adjuntos clinicos y gestion familiar"`, `git push origin main`.

## Administración
- Pestañas: Resumen, Familias, Integrantes, Centro médico, Roles y permisos, Cuentas, Invitaciones, Administradores familiares. Administradores locales es visible solo para el administrador principal.
- Selecciona la familia con sus tarjetas o el selector. El encabezado indica siempre su nombre y los conteos.
- Familias > Editar nombre: guarda en la base común; miembros y administradores familiares lo ven al volver a la ventana o en el próximo refresco (15 segundos aproximadamente).
- Solamente administrador principal y administradores locales autorizados crean familias. Selecciona una cuenta confirmada sin familia propia; esa persona queda como administrador familiar, no como administrador global. La restricción se aplica en base de datos, no solo en pantalla. Las familias previamente existentes se conservan.
- Integrantes > selecciona familia de destino, crea o edita ficha. Guardar e invitar con rol abre Roles y permisos con la ficha preseleccionada; selecciona integrante o cuidador y destinatario.
- Solo sistemasp69@gmail.com puede conceder o retirar roles de administrador local. Las reglas de V8 se mantienen.

## Centro médico (principal, local y administrador familiar)
Todas las categorías de registro (diagnóstico, alergia, antecedente, cirugía, estudio, receta/tratamiento, cita médica, reporte y comprobante de recordatorio) permiten adjuntar varios PDF, PNG, JPEG o DICOM; hasta 10 por operación y 50 MB por archivo. La línea de tiempo agrupa los registros. En Recordatorios pulsa Adjuntar comprobante para asociar evidencia a su evento. Auditoría permanece de solo lectura.
- Para añadir archivos a un registro anterior: Editar o añadir archivos. Los adjuntos anteriores se conservan; no se borran.
- Ver abre el visor; Descargar entrega el archivo original. Para DICOM, el visor básico admite formatos compatibles sin compresión; Descargar funciona también si el visor no puede interpretar el estudio.
- Exportar historial + archivos produce un ZIP que contiene Historial_clinico.pdf (tablas de datos, registros, detalles, índice de adjuntos y recordatorios) y los originales organizados por categoría. Solo PDF abre la impresión del navegador. En Reportes también se exporta un período. El ZIP tiene un límite de 200 MB y 999 adjuntos; si falla algún archivo, se informa y no se descarga un expediente parcial.
- Los miembros conservan lectura y descarga de su propio expediente, nunca las fichas ajenas ni las acciones de edición.
- Prototipo académico: usar solo información ficticia hasta revisión institucional de seguridad.

## Validación
TypeScript/Vite compiló correctamente. Se probó 10 sobre PostgreSQL de prueba con las migraciones previas, la importación de adjuntos antiguos, todas las categorías, múltiples archivos por registro, preservación de adjuntos, validación atómica y relación con paciente, denegación a miembros y cuentas externas, autorización de creación solo global, renombre, revocación y reejecución. Se verificó un PDF de varias páginas con acentos y un ZIP de prueba con integridad de originales. No se ejecutó en el Supabase real ni se publicó en GitHub Pages durante la preparación.
