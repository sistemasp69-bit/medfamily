# MedFamily — instalación en una cuenta nueva

**Base de integración académica. No apta para datos médicos reales.** Conserva la interfaz original y amplía RF-02; reconstruye el esquema y las RPC de RF-03. Los módulos clínicos, auditoría completa y pruebas en Supabase siguen pendientes. No usar el proyecto de AlertaEdu ni el de Asoculsor.

## 1. Supabase
1. Inicia sesión con la cuenta institucional. Crea un proyecto independiente `medfamily` y guarda la contraseña de PostgreSQL de forma privada.
2. SQL Editor → New query → pega TODO `supabase/01_INSTALAR_MEDFAMILY.sql` → Run una sola vez en el proyecto vacío. Después ejecuta `supabase/02_VERIFICAR.sql`. Deben aparecer cinco tablas con RLS y seis RPC `mf_...`. Si falla la instalación, no continúes con el frontend.
3. En Connect o Project Settings → API Keys, copia Project URL y Publishable key (`sb_publishable_...`), o la legacy `anon` si corresponde. No usar `sb_secret_`, `service_role`, contraseña de PostgreSQL ni tokens de acceso en el frontend.
4. Authentication: habilita registro por email, confirmación de correo y TOTP MFA; contraseña mínima de 12 caracteres. Para pruebas con usuarios autorizados, configura SMTP propio si el servicio de correo por defecto no permite enviarlas. En URL Configuration usa `http://127.0.0.1:5173/` durante pruebas y luego la URL exacta de Pages como Site URL; añade ambas a Redirect URLs.

## 2. VS Code y prueba local (Windows)
Abre la carpeta `MedFamily` (la que contiene frontend y supabase). Necesitas Node.js 22 actualizado y Git. Desde PowerShell:

```powershell
cd frontend
Copy-Item .env.example .env
code .env
```

Completa las dos variables con la URL nueva y la clave publicable. Guarda y ejecuta:

```powershell
npm.cmd ci
npm.cmd run dev
```

Abre http://127.0.0.1:5173/. Crea una cuenta de prueba, confirma correo, configura TOTP, crea dos familias y registra/edita/desactiva integrantes ficticios. No compartas el QR TOTP. Prueba invitaciones con dos cuentas ficticias (cada usuario puede copiar su UUID; el dueño invita por UUID, no por correo). Comprueba los datos desde Table Editor. Detén Vite con Ctrl+C.

## 3. GitHub institucional
Crea un repositorio vacío `medfamily` en la cuenta institucional. Si tienes permiso para publicar el código, GitHub Free requiere repositorio público para Pages; para privado revisa el plan. No incluyas datos, claves secretas ni respaldos. Invita a tu cuenta personal como colaboradora y acepta la invitación. No necesitas cambiar la cuenta de VS Code.

Desde la raíz del proyecto:

```powershell
git init
git branch -M main
git config --local credential.useHttpPath true
git config --local user.name "TU NOMBRE"
git config --local user.email "TU CORREO"
git remote add origin https://github.com/TU_CUENTA_INSTITUCIONAL/medfamily.git
git add .
git status --short
git diff --cached --stat
git commit -m "Base MedFamily con Supabase y GitHub Pages"
git push -u origin main
```

Antes del commit revisa que no aparezcan `.env`, `node_modules`, `dist`, claves ni datos reales. El nombre/correo del commit no autentican el push: si Git pide acceso, usa la cuenta autorizada. No uses `git push --force`.

## 4. Publicación automática
En el repositorio, Settings → Secrets and variables → Actions → Variables → New repository variable. Crea `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con las mismas variables de la prueba local. Son valores públicos de cliente. Luego Settings → Pages → Source → GitHub Actions. En Actions, ejecuta `Publicar MedFamily` → Run workflow (main). Revisa que build y deploy estén verdes. Copia la URL que devuelve Pages y actualiza Site URL y Redirect URLs en Supabase Auth.

El flujo publica cada push a main. El servidor Express incluido en el ZIP original queda como referencia, no se despliega; la web usa directamente la API REST y Auth de Supabase. Los registros se guardan en Supabase al usar la web, no por Git. Los cambios de estructura SQL y Edge Functions todavía requieren despliegue separado; no se ejecuta SQL automáticamente al hacer push.

## 5. Actualizaciones
```powershell
git add .
git commit -m "Descripción del cambio"
git push
```

Verifica Actions y la página. Si se actualiza SQL, prueba primero en una base de desarrollo; usa migraciones revisadas y aplica explícitamente al proyecto correcto. Nunca vuelvas a ejecutar el instalador inicial sobre una base con datos.

Consulta `ESTADO_REQUERIMIENTOS.md` y `PRUEBAS.md`. TypeScript fue comprobado con dependencias del ZIP. La compilación Vite completa no pudo comprobarse en Linux con las dependencias Windows aportadas; ejecuta `npm.cmd ci` y `npm.cmd run build` localmente. No se ejecutó el SQL en Supabase: no se ha creado ni conectado el nuevo proyecto institucional.
