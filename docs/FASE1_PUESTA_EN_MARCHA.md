# Fase 1 — Login, roles, solicitud de viabilidad y avisos de Telegram

## Qué cambia

- **Inicio de sesión obligatorio** (correo y contraseña de Supabase) y **roles**: comercial, infraestructura, preventa y admin.
- **Reglas de acceso (RLS)** en `proyectos` e `inventario`: sin sesión no se lee ni se escribe nada. Solo preventa y admin borran proyectos o modifican inventario.
- **Solicitar viabilidad** ahora funciona: guarda el proyecto, lo pasa al estado *Viabilidad solicitada* y envía un aviso al grupo de Telegram (y un correo si Resend está configurado).
- **Guardar proyecto** actualiza el proyecto abierto en lugar de crear un duplicado cada vez.
- Las rutas `/api` exigen sesión, incluida la de IA (evita que terceros gasten las claves de Gemini/DeepSeek).
- Corregida la URL de Resend, que estaba escrita en formato markdown.
- Fechas de seguimiento en hora de Colombia (antes, después de las 7 p.m. la app ya contaba el día siguiente).

## Orden de despliegue (importante)

El SQL activa las reglas de acceso. Si se ejecuta antes de publicar esta versión, la app actual (sin login) deja de ver los proyectos.

1. Revisar y fusionar el PR; esperar a que Vercel publique.
2. En Supabase → **SQL Editor**, ejecutar `supabase/migrations/001_roles_rls_viabilidad.sql`.
3. Crear los usuarios: Supabase → **Authentication → Users → Add user → Create new user**, con correo y contraseña temporal, marcando *Auto Confirm User*.
4. Asignar el rol a cada uno en **SQL Editor**:
   ```sql
   update public.perfiles set rol = 'admin'           where email = 'correo@ejemplo.com';
   update public.perfiles set rol = 'preventa'        where email = '...';
   update public.perfiles set rol = 'comercial'       where email = '...';
   update public.perfiles set rol = 'infraestructura' where email = '...';
   ```
   Un usuario sin rol puede ingresar, pero solo ve el aviso "Usuario sin rol asignado".
5. Supabase → **Authentication → URL Configuration**: poner la URL de Vercel como *Site URL* y agregar `https://<tu-app>.vercel.app/restablecer` en *Redirect URLs* (para "Olvidé mi contraseña").

## Variables de entorno en Vercel

| Variable | Obligatoria | Para qué |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Recomendada | URL del proyecto de Supabase (hay un valor por defecto en el código) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Recomendada | Clave pública *anon* de Supabase |
| `TELEGRAM_BOT_TOKEN` | Para avisos | Token que entrega @BotFather |
| `TELEGRAM_CHAT_ID` | Para avisos | ID del grupo (empieza por `-100…`) |
| `RESEND_API_KEY` | Opcional | Correo a ingeniería |
| `RESEND_FROM` | Con Resend | Remitente de un dominio verificado en Resend, p. ej. `Sinergy <viabilidad@sinergysoluciones.com>`. Con `onboarding@resend.dev` Resend solo entrega al correo dueño de la cuenta |
| `CORREO_INGENIERIA` | Con Resend | Destino por defecto del correo |
| `APP_URL` | Opcional | Enlace que aparece en el aviso de Telegram |

Después de cambiar variables en Vercel hay que volver a publicar (Redeploy).

## Crear el bot de Telegram

1. En Telegram, abrir **@BotFather**, enviar `/newbot` y elegir nombre y usuario (p. ej. `SinergyViabilidadBot`). Copiar el token en `TELEGRAM_BOT_TOKEN` en Vercel y publicar.
2. Agregar el bot al grupo de viabilidades y escribir en el grupo `/start@SinergyViabilidadBot`.
3. En la app, con usuario preventa o admin: **Proyectos y CRM → Configurar avisos de Telegram → Buscar grupos**. Copiar el ID del grupo en `TELEGRAM_CHAT_ID` y volver a publicar.

El token nunca se escribe en el código ni en chats.

## Cómo probar

1. Ingresar como comercial, dimensionar, escribir el nombre del cliente y pulsar **Solicitar viabilidad**.
2. Debe aparecer el mensaje "Proyecto pasado a Viabilidad solicitada; aviso enviado a Telegram".
3. En **Proyectos y CRM**, el proyecto aparece en la columna *Viabilidad solicitada* y el aviso llega al grupo.
4. Ingresar como comercial y confirmar que no aparece el botón × para borrar proyectos.
