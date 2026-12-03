# ZonaWa — Arquitectura y Administración Canónica (`.agent/`)

Toda la documentación operativa, reglas de diseño y especificaciones técnicas del proyecto se administran exclusivamente bajo `.agent/` y `design-system/`.

## 1. Estructura de Administración
* `.agent/architecture/database-canonical.md` — Fuente de verdad del esquema Supabase, tablas, columnas, triggers y migraciones.
* `.agent/skills/zonawa-ui-template/SKILL.md` — Reglas canónicas de UI y componentes.
* `.agent/architecture/ui-design-master.md` — Tokens oficiales generados con `ui-ux-pro-max-skill`.

## 2. Servicios y Entorno de Producción
* **Supabase Project Ref:** `dcdgsyhdspjhxekrazfb` (`Canada (Central)`).
* **Edge Functions activas:**
  * `whatsapp-webhook` (`--no-verify-jwt`) — Recepción asíncrona de eventos Evolution API, orquestación Multi-LLM y CRM webhooks.
  * `evolution-proxy` (JWT requerido) — Proxy seguro para crear instancias, obtener QR, estado de conexión y enviar mensajes sin exponer `EVOLUTION_API_TOKEN` en el cliente.
  * `crm-api` (`--no-verify-jwt`, autenticado por `Bearer zw_live_...` SHA-256) — API REST para integraciones CRM.
* **Evolution API (VPS `63.250.47.248`):** `https://app.zonawa.com` (v2.3.7 detrás de Caddy + Redis + Postgres + 2 GB swap).
