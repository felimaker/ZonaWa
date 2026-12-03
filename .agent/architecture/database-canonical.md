# ZonaWa — Esquema Canónico de Base de Datos (Supabase)

**Proyecto:** `dcdgsyhdspjhxekrazfb` (`Canada (Central)`)
**Estado:** Verificado 1:1 contra la base de datos online y el código fuente (`src/` + `supabase/functions/`).

## 1. Tablas y Vistas Activas en `public` (RLS habilitado en el 100%)

| Tabla / Vista | Columnas principales | Uso en código |
| :--- | :--- | :--- |
| `profiles` | `id`, `first_name`, `last_name`, `phone`, `timezone`, `company_name`, `plan`, `wacoin_balance`, `referral_code`, `referred_by`, `role`, `wacoin_auto_consume`, `created_at`, `updated_at` | `AuthContext`, `Profile`, `Dashboard` |
| `ai_connections` | `id`, `user_id`, `provider`, `api_key` (cifrada), `nickname`, `is_active`, `default_model`, `created_at` | `Connections`, `Numbers`, `GeneralSettings` |
| `decrypted_ai_connections` *(view)* | `id`, `user_id`, `provider`, `api_key` (descifrada por owner/service_role), `nickname`, `is_active`, `created_at` | `whatsapp-webhook` |
| `agents` | `id`, `user_id`, `name`, `role_prompt`, `model`, `rules` (`jsonb`), `temperature`, `max_tokens`, `created_at` | `Agents`, `Numbers`, `GeneralSettings`, `whatsapp-webhook` |
| `whatsapp_numbers` | `id`, `user_id`, `phone_number`, `display_name`, `session_name`, `status`, `bot_enabled`, `webhook_secret`, `created_at` | `Numbers`, `Chats`, `Dashboard`, `Consumption`, `Profile`, Edge Functions |
| `bot_configurations` | `id`, `number_id`, `agent_id`, `connection_id`, `triggers`, `handoff_triggers`, `fallback_message`, `trigger_mode`, `respond_saved_contacts`, `unsaved_contacts_action`, `inactivity_wait_minutes`, `stop_trigger`, `bot_trigger`, `continue_ai_after_manual`, `created_at`, `updated_at` | `Numbers`, `GeneralSettings`, `whatsapp-webhook` |
| `conversations` | `id`, `number_id`, `customer_phone`, `customer_name`, `status`, `last_message_at`, `created_at` | `Chats`, `Numbers`, `Dashboard`, `whatsapp-webhook`, `crm-api` |
| `messages` | `id`, `conversation_id`, `whatsapp_message_id`, `sender`, `content`, `created_at` | `Chats`, `Numbers`, `Dashboard`, `whatsapp-webhook`, `crm-api` |
| `usage_logs` | `id`, `user_id`, `number_id`, `provider`, `tokens_prompt`, `tokens_completion`, `estimated_cost`, `model_name`, `prompt_text`, `response_text`, `created_at` | `Dashboard`, `Consumption`, `Numbers`, `whatsapp-webhook` |
| `audit_logs` | `id`, `user_id`, `number_id`, `event_type`, `details`, `created_at` | `Numbers`, `whatsapp-webhook` |
| `crm_api_keys` | `id`, `user_id`, `nickname`, `api_key_hash`, `key_prefix`, `created_at`, `last_used_at` | `CrmIntegration`, `crm-api` |
| `crm_webhooks` | `id`, `user_id`, `url`, `secret`, `events`, `is_active`, `created_at` | `CrmIntegration`, `whatsapp-webhook`, `crm-api` |
| `wacoin_transactions` | `id`, `user_id`, `amount`, `type`, `description`, `created_at` | Reservada para fase de monetización (aún sin UI) |

## 2. Triggers Activos
* `auth.users`: `on_auth_user_created` → crea perfil automático.
* `public.profiles`: `tr_profile_before_insert`, `tr_profile_after_insert`.
* `public.ai_connections`: `tr_encrypt_api_key` → cifra `api_key` en inserción/actualización.
* `public.whatsapp_numbers`: `tr_check_max_whatsapp_numbers` (máx. 6), `tr_check_max_active_bots` (máx. 5).

## 3. Migraciones Oficiales
1. `supabase/migrations/20260604055430_remote_schema.sql` — Esquema base + triggers + RLS.
2. `supabase/migrations/20260718000000_add_crm_integration.sql` — Tablas `crm_api_keys` y `crm_webhooks` + políticas RLS.
3. `supabase/migrations/20260813235206_add_membership_wacoin_superadmin.sql` — Membresías, sistema WaCoin (`wacoin_transactions`), rol `superadmin` y `wacoin_auto_consume`.
