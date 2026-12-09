# Agenda técnica EcoEnergy

> **Paso a paso completo para publicarla: [GUIA.md](GUIA.md)**

App web para EcoEnergy: agenda de visitas técnicas, marcación de jornada y trabajos, validación y liquidación de horas, pendientes con calendario, vehículos, stock, facturación, cierre de visita con firma y tablero de gestión.

- **Frontend:** archivos estáticos (`index.html`), publicados con **GitHub Pages**.
- **Backend:** **Supabase** (base de datos en tiempo real, usuarios con email y contraseña, fotos y firmas).
- Sin límite de registros: la app trae los datos en tandas de 1.000 hasta completar todo.

---

## 1. Supabase (10 minutos)

1. Entrá a https://supabase.com, creá un proyecto (región São Paulo es la más cercana).
2. **SQL Editor → New query**: pegá todo el contenido de `supabase/schema.sql` y tocá **Run**.
   Crea la tabla, los permisos por rol, el tiempo real y el almacenamiento de fotos.
3. **Authentication → Providers → Email**: dejalo activado.
   Para probar rápido podés desactivar **Confirm email**; en producción conviene dejarlo activado.
4. **Project Settings → API**: copiá la **Project URL** y la **anon public key**.

## 2. Configuración

Editá `config.js`:

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://xxxxxxxx.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOi...",
  STORAGE_BUCKET: "fotos"
};
```

La *anon key* es pública por diseño: la seguridad la dan las reglas (RLS) del paso 1.

## 3. GitHub Pages

1. Creá un repositorio (por ejemplo `agenda-ecoenergy`) y subí todos los archivos de esta carpeta:
   ```bash
   git init && git add . && git commit -m "Agenda técnica EcoEnergy"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/agenda-ecoenergy.git
   git push -u origin main
   ```
   (También podés arrastrar los archivos en github.com → *Add file → Upload files*.)
2. **Settings → Pages → Build and deployment**: *Deploy from a branch*, rama `main`, carpeta `/ (root)`.
3. En 1–2 minutos queda en `https://TU-USUARIO.github.io/agenda-ecoenergy/`.
4. Volvé a Supabase → **Authentication → URL Configuration**: poné esa dirección en **Site URL** y agregala en **Redirect URLs**. Así funcionan la confirmación de email y "Olvidé mi contraseña".

## 4. Primer administrador

1. Abrí la app y tocá **Crear cuenta** con tu email.
2. En Supabase → SQL Editor, ejecutá el bloque **6) PRIMER ADMINISTRADOR** del final de `schema.sql`, cambiando el email y el nombre (sacale los `--` del comienzo de cada línea).
3. Recargá la app: ya entrás como Administración.

## 5. Sumar al equipo

1. Pasales el link. Cada uno crea su cuenta y completa **Registro de usuario** (nombre, teléfono, área).
2. En **Configuración** aparecen las solicitudes: elegí el rol y tocá **Aprobar**.
3. Cargá el **teléfono** de cada uno para los avisos por WhatsApp.

## Celular y avisos

- En el celular, abrí el link y elegí **Agregar a pantalla de inicio** (Android: menú ⋮ → *Instalar app*; iPhone: Compartir → *Agregar a inicio*). Se abre como una app, sin barra del navegador.
- En la campana tocá **Activar notificaciones del navegador**. Con la app abierta o en segundo plano, los avisos llegan como notificación del sistema con sonido y vibración.
- Con la app **cerrada**, las notificaciones llegan igual gracias al servidor de envío (función `notificar` de Supabase + Web Push). Ver GUIA.md, pasos 4 a 6 y 11.
- Además, al asignar o cambiar una visita la app ofrece mandarle el aviso por WhatsApp.

## Seguridad (resumen de las reglas)

| Datos | Quién lee | Quién escribe |
|---|---|---|
| Visitas, horas, pendientes, comentarios, vehículos, stock, cierres | Miembros aprobados | Miembros aprobados |
| Usuarios, validaciones, configuración | Miembros aprobados | Administración |
| Valores hora y liquidaciones | Administración | Administración |
| Solicitudes de registro | Administración y la propia persona | Administración y la propia persona |
| Avisos leídos de cada usuario | Solo esa persona | Solo esa persona |

Una persona que crea cuenta pero no fue aprobada no ve ningún dato.
Las fotos y firmas se guardan en el bucket `fotos` con nombres imposibles de adivinar; quien tenga el link exacto de una foto puede verla.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | La app completa |
| `supa-shim.js` | Conexión con Supabase: datos en tiempo real, ingreso, fotos |
| `config.js` | URL y clave de tu proyecto de Supabase |
| `supabase/schema.sql` | Tabla, permisos, tiempo real y almacenamiento |
| `supabase/push.sql` | Suscripciones y disparador de notificaciones |
| `supabase/functions/notificar/index.ts` | Servidor de envío de notificaciones (Edge Function) |
| `herramientas/generar-claves.html` | Genera las claves de notificaciones (VAPID) |
| `sw.js`, `manifest.webmanifest`, `icon-*.png` | Instalación en el celular y recepción de notificaciones |
| `GUIA.md` | Paso a paso de publicación |
