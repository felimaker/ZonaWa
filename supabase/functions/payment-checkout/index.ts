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

function resolveTrustedAppUrl(): string {
  const configured = Deno.env.get('APP_PUBLIC_URL')
  if (configured) {
    try {
      const u = new URL(configured)
      if (u.protocol === 'https:' || (u.protocol === 'http:' && u.hostname === 'localhost')) {
        return u.origin
      }
    } catch {
      // Fallback below
    }
  }
  return 'https://zonawa.com'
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
    const reqOrigin = req.headers.get('origin') || ''
    const appUrl = /^http:\/\/localhost:\d+$/.test(reqOrigin)
      ? reqOrigin
      : resolveTrustedAppUrl()

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401)

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: authErr } = await userClient.auth.getUser()
    if (authErr || !user) return jsonResponse({ error: 'Unauthorized' }, 401)

    const body = await req.json()
    const kind: 'plan' | 'wacoin_pack' = body.kind === 'wacoin_pack' ? 'wacoin_pack' : 'plan'
    const itemId: string = body.itemId || body.planId

    if (!itemId) return jsonResponse({ error: 'Falta itemId' }, 400)

    const adminClient = createClient(supabaseUrl, supabaseServiceKey)

    const { data: prof } = await adminClient
      .from('profiles')
      .select('is_suspended')
      .eq('id', user.id)
      .maybeSingle()

    if (prof?.is_suspended) {
      return jsonResponse({ error: 'Tu cuenta está suspendida. Contacta a soporte.' }, 403)
    }

    const { data: settings } = await adminClient
      .from('app_settings')
      .select('payment_provider, payment_mode, square_location_id, square_production_location_id')
      .eq('id', 1)
      .single()

    if (!settings || settings.payment_provider === 'none') {
      return jsonResponse({ error: 'La pasarela de pagos aún no está habilitada.' }, 400)
    }

    let itemName = ''
    let amountUsdCents = 0
    let amountCop = 0
    let wacoins = 0

    if (kind === 'plan') {
      const { data: plan } = await adminClient
        .from('subscription_plans')
        .select('*')
        .eq('id', itemId)
        .eq('is_active', true)
        .single()
      if (!plan || plan.id === 'free') return jsonResponse({ error: 'Plan inválido' }, 400)
      itemName = `ZonaWa Plan ${plan.name} (${plan.duration_days} días)`
      amountUsdCents = plan.price_usd_cents
      amountCop = plan.price_cop
      wacoins = plan.included_wacoins
    } else {
      const { data: pack } = await adminClient
        .from('wacoin_packages')
        .select('*')
        .eq('id', itemId)
        .eq('is_active', true)
        .single()
      if (!pack) return jsonResponse({ error: 'Paquete inválido' }, 400)
      wacoins = Number(pack.wacoins) + Number(pack.bonus_wacoins || 0)
      itemName = `ZonaWa ${pack.name} (${wacoins} WaCoins)`
      amountUsdCents = pack.price_usd_cents
      amountCop = pack.price_cop
    }

    if (!amountUsdCents || amountUsdCents <= 0) {
      return jsonResponse({ error: 'Monto de pago inválido para este artículo.' }, 400)
    }

    const noteMeta = JSON.stringify({
      user_id: user.id,
      kind,
      item_id: itemId,
      expected_usd_cents: amountUsdCents,
      wacoins,
      amount_cop: amountCop,
    })

    if (settings.payment_provider === 'square') {
      const isProd = settings.payment_mode === 'production'
      const squareToken = isProd
        ? Deno.env.get('SQUARE_PRODUCTION_ACCESS_TOKEN')
        : Deno.env.get('SQUARE_ACCESS_TOKEN')
      const locationId = isProd
        ? (settings.square_production_location_id || Deno.env.get('SQUARE_PRODUCTION_LOCATION_ID'))
        : (settings.square_location_id || Deno.env.get('SQUARE_LOCATION_ID'))

      if (!squareToken || !locationId) {
        return jsonResponse({
          error: isProd
            ? 'SQUARE_PRODUCTION_ACCESS_TOKEN o SQUARE_PRODUCTION_LOCATION_ID no configurados.'
            : 'SQUARE_ACCESS_TOKEN o SQUARE_LOCATION_ID no configurados.',
        }, 500)
      }

      const squareBase = isProd
        ? 'https://connect.squareup.com'
        : 'https://connect.squareupsandbox.com'

      const res = await fetch(`${squareBase}/v2/online-checkout/payment-links`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${squareToken}`,
          'Content-Type': 'application/json',
          'Square-Version': '2024-06-04',
        },
        body: JSON.stringify({
          idempotency_key: crypto.randomUUID(),
          quick_pay: {
            name: itemName,
            price_money: {
              amount: amountUsdCents,
              currency: 'USD',
            },
            location_id: locationId,
          },
          checkout_options: {
            redirect_url: `${appUrl}/billing?status=success&kind=${kind}&item=${itemId}`,
          },
          payment_note: noteMeta,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        return jsonResponse({ error: data?.errors?.[0]?.detail || 'Error al crear link en Square' }, res.status)
      }

      return jsonResponse({ checkoutUrl: data.payment_link?.url })
    }

    if (settings.payment_provider === 'stripe') {
      const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')
      if (!stripeKey) {
        return jsonResponse({ error: 'STRIPE_SECRET_KEY no está configurada.' }, 500)
      }

      const params = new URLSearchParams({
        mode: 'payment',
        success_url: `${appUrl}/billing?status=success&kind=${kind}&item=${itemId}`,
        cancel_url: `${appUrl}/billing?status=canceled`,
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][product_data][name]': itemName,
        'line_items[0][price_data][unit_amount]': String(amountUsdCents),
        'line_items[0][quantity]': '1',
        'metadata[user_id]': user.id,
        'metadata[kind]': kind,
        'metadata[item_id]': itemId,
        'metadata[wacoins]': String(wacoins),
        'metadata[amount_cop]': String(amountCop),
        customer_email: user.email || '',
      })

      const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      })

      const data = await res.json()
      if (!res.ok) {
        return jsonResponse({ error: data?.error?.message || 'Error al crear sesión en Stripe' }, res.status)
      }

      return jsonResponse({ checkoutUrl: data.url })
    }

    return jsonResponse({ error: 'Proveedor de pago no soportado' }, 400)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error'
    return jsonResponse({ error: message }, 500)
  }
})
