import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

async function processPaymentFulfillment(
  supabase: ReturnType<typeof createClient>,
  meta: {
    user_id: string
    kind: string
    item_id: string
    wacoins?: number
    amount_cop?: number
  },
  provider: 'square' | 'stripe',
  externalId: string | null
) {
  const { user_id, kind, item_id } = meta
  if (!user_id || !item_id) return

  if (kind === 'wacoin_pack') {
    const { data: pack } = await supabase
      .from('wacoin_packages')
      .select('name, wacoins, bonus_wacoins')
      .eq('id', item_id)
      .single()

    const coins = pack ? Number(pack.wacoins) + Number(pack.bonus_wacoins || 0) : Number(meta.wacoins || 0)
    if (coins > 0) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('wacoin_balance')
        .eq('id', user_id)
        .single()

      await supabase
        .from('profiles')
        .update({
          wacoin_balance: (prof?.wacoin_balance || 0) + coins,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user_id)

      await supabase.from('wacoin_transactions').insert({
        user_id,
        amount: coins,
        type: 'purchase',
        description: `Compra ${pack?.name || item_id} (${provider})`,
      })
    }
    return
  }

  // Subscription plan purchase
  const { data: plan } = await supabase
    .from('subscription_plans')
    .select('id, name, duration_days, included_wacoins, price_cop')
    .eq('id', item_id)
    .single()

  if (!plan) return

  const nextEnd = new Date()
  nextEnd.setDate(nextEnd.getDate() + (plan.duration_days || 30))

  const { data: prof } = await supabase
    .from('profiles')
    .select('wacoin_balance')
    .eq('id', user_id)
    .single()

  await supabase
    .from('profiles')
    .update({
      plan: plan.id,
      plan_expires_at: nextEnd.toISOString(),
      wacoin_balance: (prof?.wacoin_balance || 0) + (plan.included_wacoins || 0),
      updated_at: new Date().toISOString(),
    })
    .eq('id', user_id)

  await supabase.from('subscriptions').insert({
    user_id,
    provider,
    external_subscription_id: externalId,
    plan: plan.id,
    amount_cop: plan.price_cop || meta.amount_cop || 0,
    status: 'active',
    current_period_end: nextEnd.toISOString(),
  })

  if (plan.included_wacoins > 0) {
    await supabase.from('wacoin_transactions').insert({
      user_id,
      amount: plan.included_wacoins,
      type: 'subscription_credit',
      description: `Créditos incluidos Plan ${plan.name} (${provider})`,
    })
  }
}

serve(async (req) => {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const rawBody = await req.text()
    const payload = JSON.parse(rawBody)

    // 1. Stripe Webhook
    if (req.headers.get('stripe-signature')) {
      if (payload?.type === 'checkout.session.completed') {
        const session = payload.data?.object
        const meta = session?.metadata
        if (meta?.user_id && meta?.item_id) {
          await processPaymentFulfillment(
            supabase,
            {
              user_id: meta.user_id,
              kind: meta.kind || 'plan',
              item_id: meta.item_id,
              wacoins: Number(meta.wacoins || 0),
              amount_cop: Number(meta.amount_cop || 0),
            },
            'stripe',
            session.id || null
          )
        }
      }
      return new Response(JSON.stringify({ received: true }), { status: 200 })
    }

    // 2. Square Webhook
    if (req.headers.get('x-square-hmacsha256-signature') || payload?.type?.startsWith('payment.')) {
      const payment = payload?.data?.object?.payment
      if (payment?.status === 'COMPLETED' && payment?.note) {
        try {
          const meta = JSON.parse(payment.note)
          if (meta?.user_id && meta?.item_id) {
            await processPaymentFulfillment(supabase, meta, 'square', payment.id || null)
          }
        } catch {
          // Ignore non-JSON payment notes
        }
      }
      return new Response(JSON.stringify({ received: true }), { status: 200 })
    }

    return new Response(JSON.stringify({ ignored: true }), { status: 200 })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Webhook error'
    return new Response(JSON.stringify({ error: message }), { status: 400 })
  }
})
