# Guía paso a paso: publicar la Agenda técnica EcoEnergy

Tiempo total: entre 40 y 60 minutos. No hace falta instalar nada en la compu salvo para el paso 5 (opción B).

Vas a usar tres cosas, las tres con plan gratuito:

| Servicio | Para qué |
|---|---|
| **Supabase** | Base de datos, usuarios, fotos y el servidor que envía las notificaciones |
| **GitHub** | Donde queda publicada la app (GitHub Pages) |
| **Un navegador** | Para generar las claves de notificaciones |

Antes de empezar, descomprimí el ZIP en una carpeta.

---

## Paso 1 · Crear el proyecto en Supabase

1. Entrá a **https://supabase.com** → *Start your project* → ingresá con tu cuenta de GitHub o con email.
2. *New project*:
   - **Name:** `agenda-ecoenergy`
   - **Database Password:** inventá una y guardala.
   - **Region:** *South America (São Paulo)*.
3. Esperá 1 o 2 minutos a que termine de crearse.
4. Andá a **Project Settings** (engranaje) → **API** y copiá en un bloc de notas:
   - **Project URL** (ej. `https://abcdxyz.supabase.co`)
   - **anon public** key (una clave larga que empieza con `eyJ…`)
   - **Reference ID** del proyecto (las letras de la URL, ej. `abcdxyz`)

## Paso 2 · Crear la base de datos

1. En Supabase, menú izquierdo → **SQL Editor** → *New query*.
2. Abrí el archivo `supabase/schema.sql` con el Bloc de notas, copiá **todo** y pegalo.
3. Tocá **Run**. Tiene que decir *Success. No rows returned*.

Esto crea la tabla de datos, los permisos de cada rol, la actualización en tiempo real y el lugar donde se guardan fotos y firmas.

## Paso 3 · Configurar el ingreso de usuarios

1. **Authentication → Sign In / Providers → Email**: verificá que esté activado.
2. Para las primeras pruebas podés desactivar **Confirm email** (así no hace falta confirmar por correo). Antes de usarla en serio, volvé a activarlo.

## Paso 4 · Generar las claves de notificaciones

1. Abrí con doble clic el archivo `herramientas/generar-claves.html` en tu navegador.
2. Tocá **Generar claves**. Aparecen tres valores. Copialos al bloc de notas:
   - **Clave pública** (VAPID_PUBLIC_KEY)
   - **Clave privada** (VAPID_PRIVATE_KEY)
   - **Secreto del disparador** (WEBHOOK_SECRET)

> La clave privada y el secreto **no** se suben a GitHub. Solo van en Supabase.

## Paso 5 · Publicar el servidor de envío (función "notificar")

### Opción A · Desde la web de Supabase (sin instalar nada)

1. Menú izquierdo → **Edge Functions** → *Deploy a new function* → **Via Editor**.
2. **Function name:** `notificar` (exactamente así).
3. Borrá el código de ejemplo, abrí `supabase/functions/notificar/index.ts`, copiá todo y pegalo.
4. Tocá **Deploy function**.
5. Dentro de la función → pestaña **Details** (o *Settings*) → desactivá **Enforce JWT Verification** (Verify JWT) y guardá.
   *La función se protege con el secreto del disparador.*
6. **Edge Functions → Secrets** (o *Manage secrets*) → agregá estos cinco:

| Name | Value |
|---|---|
| `VAPID_PUBLIC_KEY` | la clave pública del paso 4 |
| `VAPID_PRIVATE_KEY` | la clave privada del paso 4 |
| `VAPID_SUBJECT` | `mailto:` + un email de contacto, ej. `mailto:admin@ecoenergy.com.ar` |
| `WEBHOOK_SECRET` | el secreto del paso 4 |
| `APP_URL` | la dirección donde va a quedar la app (paso 7), ej. `https://tu-usuario.github.io/agenda-ecoenergy/` |

### Opción B · Con la terminal (si ya usás Supabase CLI)

```bash
npx supabase login
npx supabase link --project-ref TU-REFERENCE-ID
npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:admin@ecoenergy.com.ar WEBHOOK_SECRET=... APP_URL=https://tu-usuario.github.io/agenda-ecoenergy/
npx supabase functions deploy notificar --no-verify-jwt
```

## Paso 6 · Conectar la base con el servidor de envío

1. Abrí `supabase/push.sql` con el Bloc de notas y cambiá las **dos** líneas marcadas `<<< CAMBIAR`:
   - `https://TU-PROYECTO.supabase.co` → tu **Project URL** (paso 1).
   - `TU-SECRETO-LARGO` → el **secreto del disparador** (paso 4).
2. **SQL Editor** → *New query* → pegá todo el archivo → **Run**.

Desde ahora, cada vez que se asigna o cambia una visita, se deja un comentario, se asigna una tarea o llega una solicitud de registro, Supabase envía la notificación.

## Paso 7 · Completar `config.js` y publicar en GitHub

1. Abrí `config.js` y completá:
   ```js
   SUPABASE_URL: "https://abcdxyz.supabase.co",      // paso 1
   SUPABASE_ANON_KEY: "eyJhbGciOi...",              // paso 1
   STORAGE_BUCKET: "fotos",
   VAPID_PUBLIC_KEY: "BAbc..."                       // paso 4, solo la PÚBLICA
   ```
2. En **https://github.com** → *New repository*:
   - **Repository name:** `agenda-ecoenergy`
   - **Public** (GitHub Pages gratis requiere repositorio público; los datos igual quedan protegidos en Supabase).
   - *Create repository*.
3. En el repositorio nuevo → *uploading an existing file* → arrastrá **todo el contenido** de la carpeta (incluidas las carpetas `supabase` y `herramientas`) → *Commit changes*.
4. **Settings → Pages** → *Build and deployment*: Source **Deploy from a branch**, Branch **main**, carpeta **/ (root)** → *Save*.
5. Esperá 1 o 2 minutos y recargá esa página: aparece la dirección, por ejemplo `https://tu-usuario.github.io/agenda-ecoenergy/`.
6. Si en el paso 5 pusiste otra dirección en `APP_URL`, corregila en los secretos de Supabase.

## Paso 8 · Avisarle a Supabase cuál es la dirección de la app

**Authentication → URL Configuration**:
- **Site URL:** la dirección de GitHub Pages.
- **Redirect URLs:** agregá la misma dirección.

Sin esto no funcionan la confirmación de email ni "Olvidé mi contraseña".

## Paso 9 · Crear el primer administrador

1. Abrí la app → **No tengo cuenta: crear una** → completá nombre, email y contraseña.
2. En Supabase → **SQL Editor** → pegá el bloque del final de `schema.sql` (sección **6) PRIMER ADMINISTRADOR**), **sin** los `--` del comienzo de cada línea, con tu email y tu nombre → **Run**.
3. Recargá la app: ya entrás como **Administración** con todas las secciones.

## Paso 10 · Sumar al equipo

1. Pasale el link a Micaela, Antonella y Joaquín (y al resto).
2. Cada uno crea su cuenta y completa **Registro de usuario** con nombre, teléfono y área.
3. A vos te llega una notificación **"Nueva solicitud de registro"**. En **Configuración** elegí el rol y tocá **Aprobar**.
4. Si Antonella va a validar horas y liquidar, aprobala con rol **Administración**.

## Paso 11 · Instalar en el celular y activar las notificaciones

Cada persona, en su celular:

**Android (Chrome)**
1. Abrir el link → menú ⋮ → **Instalar app** (o *Agregar a pantalla de inicio*).
2. Abrir la app desde el ícono, ingresar, tocar la **campana** → **Activar notificaciones en este dispositivo** → *Permitir*.

**iPhone (iOS 16.4 o más nuevo)**
1. Abrir el link en **Safari** → botón Compartir → **Agregar a inicio**.
2. Abrir la app **desde el ícono** (en iPhone las notificaciones solo funcionan así), ingresar, tocar la **campana** → **Activar notificaciones en este dispositivo** → *Permitir*.

Cuando está activo, la campana muestra **"✓ Notificaciones activas en este dispositivo, aun con la app cerrada"**.

## Paso 12 · Probar que llega con la app cerrada

1. Joaquín instala la app, activa las notificaciones y **cierra la app** (o bloquea el celular).
2. Desde otra compu o celular, Micaela asigna a Joaquín una visita con un comentario.
3. En pocos segundos a Joaquín le llega: **"Te asignaron una visita — Micaela: Panadería La Espiga · mié 09/12 14:00 — Llevá el kit"**. Al tocarla se abre la Agenda.

---

## Qué notificaciones envía el servidor

| Situación | A quién | Mensaje |
|---|---|---|
| Asignan una visita | Al técnico asignado | Te asignaron una visita (con el comentario, si hay) |
| Cambian fecha, hora, dirección, vehículo o datos, o cancelan | A los técnicos de la visita | Cambió una visita tuya |
| Quitan a un técnico | A ese técnico | Te quitaron de una visita |
| Comentario nuevo | Técnicos de la visita y quien la agendó | Nuevo comentario |
| Asignan o cambian un pendiente | Al responsable | Te asignaron una tarea / Cambió una tarea tuya |
| Alguien pide acceso | A administración | Nueva solicitud de registro |

Nunca se le avisa a quien hizo el cambio.

## Si algo no funciona

| Problema | Qué revisar |
|---|---|
| Pantalla "Falta configurar Supabase" | `config.js` sin completar o mal copiado |
| "Email o contraseña incorrectos" al crear cuenta | Si **Confirm email** está activo, primero hay que confirmar el correo |
| Entro pero veo "Registro de usuario" siendo el dueño | Falta el paso 9 o el email del bloque SQL no coincide |
| La campana no muestra el botón de notificaciones | En iPhone, abrir desde el ícono de inicio; en Android, usar Chrome |
| No llegan las notificaciones | **Edge Functions → notificar → Logs**: si dice 401, el secreto de `push.sql` no coincide con `WEBHOOK_SECRET`. Si no hay registros, revisar la URL en `push.sql` |
| Llegaban y dejaron de llegar | Cada dispositivo vuelve a tocar **Activar notificaciones** (por ejemplo, después de borrar datos del navegador) |

## Datos importantes

- **Sin límite de registros:** la app trae los datos en tandas de 1.000 hasta completar todo.
- **Copia de seguridad:** el plan gratuito de Supabase no guarda copias automáticas descargables; conviene sumar este proyecto al backup diario que ya usan.
- **Plan gratuito:** Supabase pausa los proyectos gratuitos que pasan una semana sin uso; con uso diario no pasa. Para producción conviene el plan Pro.
