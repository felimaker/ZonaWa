import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, DELETE, PUT',
}

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false
    }
    if (
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^0\./.test(host) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
      host === '[::1]' ||
      host.startsWith('[fc') ||
      host.startsWith('[fd') ||
      host.startsWith('[fe80')
    ) {
      return false
    }
    return true
  } catch {
    return false
  }
}

function generateSecureWebhookSecret(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return 'zw_sec_' + Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message)
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // 1. Authenticate Request
    const authHeader = req.headers.get('Authorization')
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing or invalid Authorization header. Must be Bearer token.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const token = authHeader.substring(7).trim()
    const tokenHash = await sha256(token)

    // Query DB for API key hash
    const { data: keyRecord, error: keyErr } = await supabase
      .from('crm_api_keys')
      .select('user_id')
      .eq('api_key_hash', tokenHash)
      .maybeSingle()

    if (keyErr || !keyRecord) {
      return new Response(JSON.stringify({ error: 'Unauthorized. Invalid API Key.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const userId = keyRecord.user_id

    // Update last used at asynchronously
    supabase
      .from('crm_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('api_key_hash', tokenHash)
      .then(() => {})

    // 2. Routing
    const parsedUrl = new URL(req.url)
    const path = parsedUrl.pathname
    const method = req.method

    // GET /crm-api/v1/conversations
    if (method === 'GET' && (path === '/crm-api/v1/conversations' || path === '/crm-api/v1/conversations/')) {
      const { data: numbers } = await supabase
        .from('whatsapp_numbers')
        .select('id')
        .eq('user_id', userId)

      if (!numbers || numbers.length === 0) {
        return new Response(JSON.stringify([]), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const numberIds = numbers.map(n => n.id)
      const { data: conversations, error: convErr } = await supabase
        .from('conversations')
        .select('id, customer_phone, customer_name, status, last_message_at, created_at, number_id')
        .in('number_id', numberIds)
        .order('last_message_at', { ascending: false })

      if (convErr) throw convErr

      return new Response(JSON.stringify(conversations || []), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // GET /crm-api/v1/conversations/:id/messages
    const messagesRegex = /^\/crm-api\/v1\/conversations\/([a-f0-9-]+)\/messages\/?$/
    const messagesMatch = path.match(messagesRegex)
    if (method === 'GET' && messagesMatch) {
      const convId = messagesMatch[1]

      // Verify conversation belongs to user's numbers
      const { data: conv, error: checkErr } = await supabase
        .from('conversations')
        .select('id, number_id, whatsapp_numbers(user_id)')
        .eq('id', convId)
        .single()

      if (checkErr || !conv || (conv.whatsapp_numbers as any)?.user_id !== userId) {
        return new Response(JSON.stringify({ error: 'Conversation not found or access denied.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const { data: messages, error: msgsErr } = await supabase
        .from('messages')
        .select('id, sender, content, whatsapp_message_id, created_at')
        .eq('conversation_id', convId)
        .order('created_at', { ascending: true })

      if (msgsErr) throw msgsErr

      return new Response(JSON.stringify(messages || []), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // POST /crm-api/v1/messages/send
    if (method === 'POST' && path === '/crm-api/v1/messages/send') {
      const body = await req.json()
      const { number_id, recipient_phone, text } = body

      if (!number_id || !recipient_phone || !text) {
        return new Response(JSON.stringify({ error: 'Missing parameters. number_id, recipient_phone, and text are required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Verify number belongs to user
      const { data: numberData, error: numErr } = await supabase
        .from('whatsapp_numbers')
        .select('id, session_name')
        .eq('id', number_id)
        .eq('user_id', userId)
        .maybeSingle()

      if (numErr || !numberData) {
        return new Response(JSON.stringify({ error: 'WhatsApp number instance not found or access denied.' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const EVOLUTION_API_URL = Deno.env.get('EVOLUTION_API_URL')!
      const EVOLUTION_API_TOKEN = Deno.env.get('EVOLUTION_API_TOKEN')!

      // Forward to Evolution API
      const cleanPhone = recipient_phone.replace(/\D/g, '') // remove non-digits
      const evoUrl = `${EVOLUTION_API_URL}/message/sendText/${numberData.session_name}`
      const evoRes = await fetch(evoUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': EVOLUTION_API_TOKEN
        },
        body: JSON.stringify({
          number: cleanPhone,
          text: text,
          delay: 1000
        })
      })

      if (!evoRes.ok) {
        const errText = await evoRes.text()
        console.error('Evolution API error response:', errText)
        return new Response(JSON.stringify({ error: 'Failed to send message via Evolution API', details: errText }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Get or Create Conversation
      let { data: conv, error: findConvErr } = await supabase
        .from('conversations')
        .select('id')
        .eq('number_id', number_id)
        .eq('customer_phone', cleanPhone)
        .maybeSingle()

      if (findConvErr) throw findConvErr

      if (!conv) {
        const { data: newConv, error: createConvErr } = await supabase
          .from('conversations')
          .insert({
            number_id: number_id,
            customer_phone: cleanPhone,
            customer_name: cleanPhone,
            last_message_at: new Date().toISOString()
          })
          .select()
          .single()

        if (createConvErr) throw createConvErr
        conv = newConv
      }

      // Save Message to DB
      const { data: insertedMsg, error: msgErr } = await supabase
        .from('messages')
        .insert({
          conversation_id: conv.id,
          sender: 'agent',
          content: text
        })
        .select()
        .single()

      if (msgErr) throw msgErr

      // Update Conversation last_message_at
      await supabase
        .from('conversations')
        .update({ last_message_at: new Date().toISOString() })
        .eq('id', conv.id)

      return new Response(JSON.stringify(insertedMsg), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // POST /crm-api/v1/webhooks
    if (method === 'POST' && path === '/crm-api/v1/webhooks') {
      const body = await req.json()
      const { url, events } = body

      if (!url || typeof url !== 'string' || !events || !Array.isArray(events) || events.length === 0) {
        return new Response(JSON.stringify({ error: 'url (string) and non-empty events (array) are required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (!isSafePublicHttpsUrl(url)) {
        return new Response(JSON.stringify({ error: 'Invalid webhook URL. Must be a public https:// endpoint.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const allowedEvents = new Set(['message.received', 'message.sent'])
      const sanitizedEvents = events.filter((ev) => typeof ev === 'string' && allowedEvents.has(ev))
      if (sanitizedEvents.length === 0) {
        return new Response(JSON.stringify({ error: 'Invalid events. Allowed: message.received, message.sent.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const randomSecret = generateSecureWebhookSecret()

      const { data: webhook, error: webErr } = await supabase
        .from('crm_webhooks')
        .insert({
          user_id: userId,
          url: url.trim(),
          secret: randomSecret,
          events: sanitizedEvents,
          is_active: true
        })
        .select()
        .single()

      if (webErr) throw webErr

      return new Response(JSON.stringify(webhook), {
        status: 201,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // GET /crm-api/v1/webhooks
    if (method === 'GET' && path === '/crm-api/v1/webhooks') {
      const { data: webhooks, error: webErr } = await supabase
        .from('crm_webhooks')
        .select('id, url, events, is_active, created_at')
        .eq('user_id', userId)

      if (webErr) throw webErr

      return new Response(JSON.stringify(webhooks || []), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // DELETE /crm-api/v1/webhooks/:id
    const webhookDeleteRegex = /^\/crm-api\/v1\/webhooks\/([a-f0-9-]+)\/?$/
    const webhookDeleteMatch = path.match(webhookDeleteRegex)
    if (method === 'DELETE' && webhookDeleteMatch) {
      const webhookId = webhookDeleteMatch[1]

      const { error: delErr } = await supabase
        .from('crm_webhooks')
        .delete()
        .eq('id', webhookId)
        .eq('user_id', userId)

      if (delErr) throw delErr

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Default route: 404
    return new Response(JSON.stringify({ error: `Route not found: ${method} ${path}` }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (err: any) {
    console.error('CRM API general error:', err)
    return new Response(JSON.stringify({ error: err.message || 'Internal Server Error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
