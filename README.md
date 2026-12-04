# KioskoControl — Fase 2

Aplicación base de inventario para kiosko construida con Vite, React, Tailwind CSS y Supabase. Esta fase incluye autenticación real, autorización por rol, tema claro/oscuro, layout responsivo, contadores de incidentes/alertas y administración de usuarios mediante una Edge Function segura.

## Configuración local

Requisitos: Node.js y npm.

```bash
npm install
cp .env.example .env
npm run dev
```

Completa `.env` con:

```dotenv
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=tu_publishable_key
```

La clave pública usa el prefijo `sb_publishable_`. Nunca agregues una clave `service_role` al frontend ni al repositorio. El archivo `.env` está excluido por `.gitignore`.

## Accesos semilla

| Rol | Usuario | Contraseña |
| --- | --- | --- |
| Administrador | `admin` | `Admin123!` |
| Personal | `personal` | `Personal123!` |

El campo de acceso acepta el usuario simple; la aplicación lo normaliza internamente a `@kiosko.local`.

## Comandos

```bash
npm run dev       # servidor de desarrollo
npm run build     # compilación de producción
npm run preview   # vista previa del build
npm run test:auth # Auth admin/personal, perfiles, lotes y control Edge (solo lectura/probe)
```

La prueba de autenticación abre y cierra sesiones de los dos usuarios semilla. Su llamada de prueba a `admin-users` no crea ni modifica usuarios: verifica que una acción desconocida llegue hasta ADMIN (HTTP 400) y que PERSONAL sea rechazado (HTTP 403).

## Administración de usuarios

`src/pages/UsuariosPage.jsx` lee perfiles con Supabase y realiza todas las mutaciones exclusivamente mediante `admin-users`. La función `supabase/functions/admin-users/index.ts` comprueba JWT, rol ADMIN y cuenta activa antes de crear usuarios, actualizar nombre/rol, restablecer contraseñas o activar/desactivar cuentas. La `service_role` solo se obtiene de los secretos del entorno Deno de Supabase.

Para publicar cambios de la función usando Supabase CLI autenticado:

```bash
supabase functions deploy admin-users --project-ref fnwmfqihefrhmqzcbqde
```

## Notificaciones por Telegram

La función `supabase/functions/notificar-telegram/index.ts` envía al administrador un mensaje cuando se registra un incidente. El token del bot y el chat ID se guardan únicamente como secretos de Supabase:

```bash
supabase secrets set TELEGRAM_BOT_TOKEN=...
supabase secrets set TELEGRAM_ADMIN_CHAT_ID=...
supabase functions deploy notificar-telegram --project-ref fnwmfqihefrhmqzcbqde
```

Para obtenerlos:

1. En Telegram abre `@BotFather`, ejecuta `/newbot` y guarda el token.
2. Escribe `/start` al bot desde la cuenta del administrador.
3. Abre `https://api.telegram.org/bot<TOKEN>/getUpdates` y copia `message.chat.id` como `TELEGRAM_ADMIN_CHAT_ID`.

Si Telegram está temporalmente caído, el incidente se conserva en Supabase y la aplicación continúa funcionando; solo se omite la notificación.

## Publicar el frontend en Vercel

El proyecto es un frontend Vite. En Vercel configura:

- Build command: `npm run build`
- Output directory: `dist`
- Install command: `npm ci`

En **Settings → Environment Variables** agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` para `Production`, `Preview` y `Development`. No agregues `TELEGRAM_BOT_TOKEN` en Vercel: pertenece a los secretos de Supabase.

No se modifican las migraciones de Fase 1. Las rutas restantes contienen placeholders que se reemplazarán en las fases siguientes.
