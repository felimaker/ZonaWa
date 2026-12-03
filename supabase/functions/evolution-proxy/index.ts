import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

function buildCorsHeaders(req: Request) {
  const origin = req.headers.get('origin') || ''
  const configured = Deno.env.get('APP_PUBLIC_URL') || ''
  const allowedOrigins = new Set([
    'https://zonawa.com',
    'https://www.zonawa.com',
  ])
  if (configured) {
    try {
      allowedOrigins.add(new URL(configured).origin)
    } catch {
      // ignore invalid APP_PUBLIC_URL
    }
  }
  const isAllowed =
    allowedOrigins.has(origin) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)

  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://zonawa.com',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
}

async function assertInstanceOwnership(
  adminClient: ReturnType<typeof createClient>,
  userId: string,
  instanceName: string
) {
  const { data, error } = await adminClient
    .from('whatsapp_numbers')
    .select('id')
    .eq('user_id', userId)
    .eq('session_name', instanceName)
    .maybeSingle()

  if (error || !data) {
    return false
  }
  return true
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req)
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const evolutionUrl = Deno.env.get('EVOLUTION_API_URL')
    const evolutionToken = Deno.env.get('EVOLUTION_API_TOKEN')

    if (!evolutionUrl || !evolutionToken) {
      return jsonResponse({ error: 'Evolution API credentials are not configured on the server.' }, 500)
    }

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401)
    }

    // Verify authenticated user from JWT
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: authErr } = await userClient.auth.getUser()
    if (authErr || !user) {
      return jsonResponse({ error: 'Unauthorized' }, 401)
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey)
    const { action, instanceName, number, text, webhookUrl } = await req.json()

    if (!action || !instanceName) {
      return jsonResponse({ error: 'Missing required fields: action and instanceName' }, 400)
    }

    const baseUrl = evolutionUrl.endsWith('/') ? evolutionUrl.slice(0, -1) : evolutionUrl
    const evoHeaders = {
      'Content-Type': 'application/json',
      'apikey': evolutionToken,
    }

    if (action === 'createInstance') {
      const [{ count, error: countErr }, { data: limits }] = await Promise.all([
        adminClient
          .from('whatsapp_numbers')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id),
        adminClient.rpc('get_user_plan_limits', { p_user_id: user.id }).maybeSingle(),
      ])

      if (countErr) throw countErr
      if (limits?.suspended) {
        return jsonResponse({ error: 'Tu cuenta está suspendida. Contacta a soporte.' }, 403)
      }
      if (limits?.is_expired) {
        return jsonResponse({ error: 'Tu prueba gratuita de 7 días o plan ha expirado.' }, 403)
      }
      const maxNumbers = limits?.max_numbers ?? 1
      if ((count || 0) >= maxNumbers) {
        return jsonResponse({ error: `Límite de tu plan alcanzado: máximo ${maxNumbers} número(s) de WhatsApp.` }, 403)
      }

      const res = await fetch(`${baseUrl}/instance/create`, {
        method: 'POST',
        headers: evoHeaders,
        body: JSON.stringify({
          instanceName,
          qrcode: true,
          integration: 'WHATSAPP-BAILEYS',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return jsonResponse({ error: data.message || `Evolution error (${res.status})` }, res.status)
      return jsonResponse(data)
    }

    // All other actions require existing ownership of the WhatsApp instance
    const isOwner = await assertInstanceOwnership(adminClient, user.id, instanceName)
    if (!isOwner) {
      return jsonResponse({ error: 'Forbidden: instance not found or not owned by user' }, 403)
    }

    if (action === 'getInstanceQR') {
      const res = await fetch(`${baseUrl}/instance/connect/${instanceName}`, { headers: evoHeaders })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return jsonResponse({ error: data.message || `Evolution error (${res.status})` }, res.status)
      return jsonResponse(data)
    }

    if (action === 'logoutInstance') {
      const res = await fetch(`${baseUrl}/instance/logout/${instanceName}`, {
        method: 'DELETE',
        headers: evoHeaders,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return jsonResponse({ error: data.message || `Evolution error (${res.status})` }, res.status)
      return jsonResponse(data)
    }

    if (action === 'getConnectionState') {
      const res = await fetch(`${baseUrl}/instance/connectionState/${instanceName}`, { headers: evoHeaders })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return jsonResponse({ error: data.message || `Evolution error (${res.status})` }, res.status)
      return jsonResponse(data)
    }

    if (action === 'setWebhook') {
      const expectedPrefix = `${supabaseUrl}/functions/v1/whatsapp-webhook`
      if (!webhookUrl || !String(webhookUrl).startsWith(expectedPrefix)) {
        return jsonResponse({ error: 'Invalid webhookUrl target' }, 400)
      }
      // Enforce tenant webhook_secret on server side so webhook authentication can never be omitted
      const { data: numRow } = await adminClient
        .from('whatsapp_numbers')
        .select('webhook_secret')
        .eq('user_id', user.id)
        .eq('session_name', instanceName)
        .maybeSingle()

      const finalWebhookUrl = numRow?.webhook_secret
        ? `${expectedPrefix}?secret=${encodeURIComponent(numRow.webhook_secret)}`
        : webhookUrl

      const res = await fetch(`${baseUrl}/webhook/set/${instanceName}`, {
        method: 'POST',
        headers: evoHeaders,
        body: JSON.stringify({
          webhook: {
            enabled: true,
            url: finalWebhookUrl,
            byEvents: false,
            webhookByEvents: false,
            events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return jsonResponse({ error: data.message || `Evolution error (${res.status})` }, res.status)
      return jsonResponse(data)
    }

    if (action === 'sendTextMessage') {
      if (!number || !text) {
        return jsonResponse({ error: 'Missing number or text' }, 400)
      }
      const res = await fetch(`${baseUrl}/message/sendText/${instanceName}`, {
        method: 'POST',
        headers: evoHeaders,
        body: JSON.stringify({
          number,
          text,
          delay: 1200,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) return jsonResponse({ error: data.message || `Evolution error (${res.status})` }, res.status)
      return jsonResponse(data)
    }

    return jsonResponse({ error: `Unsupported action: ${action}` }, 400)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error'
    console.error('evolution-proxy error:', message)
    return jsonResponse({ error: message }, 500)
  }
})
