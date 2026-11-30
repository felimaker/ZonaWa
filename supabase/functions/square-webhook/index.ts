import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  verifySquareSignature,
  isEventTimestampValid,
  isOutOfOrderEvent,
  resolveEnvironmentFromLocation,
  isAuthorizedLocation,
} from './security.ts'

declare const EdgeRuntime: { waitUntil?: (promise: Promise<unknown>) => void } | undefined

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function extractEntityId(eventType: string, obj: Record<string, unknown>): string | null {
  if (eventType.startsWith('payment.')) {
    const p = obj.payment as Record<string, unknown> | undefined
    return (p?.id as string) || null
  }
  if (eventType.startsWith('refund.')) {
    const r = obj.refund as Record<string, unknown> | undefined
    return (r?.id as string) || null
  }
  if (eventType.startsWith('invoice.')) {
    const inv = obj.invoice as Record<string, unknown> | undefined
    return (inv?.id as string) || null
  }
  if (eventType.startsWith('subscription.')) {
    const sub = obj.subscription as Record<string, unknown> | undefined
    return (sub?.id as string) || null
  }
  return null
}

function extractLocationId(obj: Record<string, unknown>): string | null {
  for (const key of ['payment', 'refund', 'invoice', 'subscription']) {
    const nested = obj[key] as Record<string, unknown> | undefined
    if (nested?.location_id && typeof nested.location_id === 'string') {
      return nested.location_id
    }
  }
  return null
}

async function processSquareEvent(
  supabase: ReturnType<typeof createClient>,
  params: {
    eventId: string
    eventType: string
    eventCreatedAt: string
    environment: 'sandbox' | 'production'
    merchantId: string | null
    entityId: string | null
    dataObject: Record<string, unknown>
  }
) {
  const { eventId, eventType, eventCreatedAt, environment, merchantId, entityId, dataObject } = params

  try {
    // Check out-of-order delivery against latest processed event for same entity
    if (entityId) {
      const { data: prevEvent } = await supabase
        .from('square_webhook_events')
        .select('event_created_at')
        .eq('entity_id', entityId)
        .eq('status', 'processed')
        .neq('event_id', eventId)
        .order('event_created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (isOutOfOrderEvent(prevEvent?.event_created_at, eventCreatedAt)) {
        console.log(`[square-webhook] Out-of-order event ignored: ${eventId} (${eventType})`)
        await supabase
          .from('square_webhook_events')
          .update({ status: 'ignored', error_summary: 'Out-of-order event', processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }
    }

    // 1. PAYMENTS (payment.created / payment.updated)
    if (eventType === 'payment.created' || eventType === 'payment.updated') {
      const payment = dataObject.payment as Record<string, unknown> | undefined
      if (!payment || payment.status !== 'COMPLETED') {
        await supabase
          .from('square_webhook_events')
          .update({ status: 'ignored', error_summary: `Payment status: ${payment?.status || 'unknown'}`, processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }

      const paymentId = payment.id as string
      const noteRaw = payment.note as string | undefined
      if (!noteRaw) {
        await supabase
          .from('square_webhook_events')
          .update({ status: 'ignored', error_summary: 'Missing payment_note metadata', processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }

      let meta: { user_id?: string; kind?: string; item_id?: string; wacoins?: number; amount_cop?: number }
      try {
        meta = JSON.parse(noteRaw)
      } catch {
        await supabase
          .from('square_webhook_events')
          .update({ status: 'ignored', error_summary: 'Non-JSON payment_note', processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }

      if (!meta.user_id || !meta.item_id) {
        await supabase
          .from('square_webhook_events')
          .update({ status: 'ignored', error_summary: 'Incomplete tenant metadata', processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }

      // Verify tenant exists in backend
      const { data: prof } = await supabase
        .from('profiles')
        .select('id, wacoin_balance')
        .eq('id', meta.user_id)
        .maybeSingle()

      if (!prof) {
        await supabase
          .from('square_webhook_events')
          .update({ status: 'failed', error_summary: 'Tenant profile not found', processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }

      // Idempotency on paymentId in subscriptions
      const { data: existingSub } = await supabase
        .from('subscriptions')
        .select('id')
        .eq('external_payment_id', paymentId)
        .maybeSingle()

      if (existingSub) {
        await supabase
          .from('square_webhook_events')
          .update({ status: 'ignored', error_summary: 'Payment already fulfilled', processed_at: new Date().toISOString() })
          .eq('event_id', eventId)
        return
      }

      if (meta.kind === 'wacoin_pack') {
        const { data: pack } = await supabase
          .from('wacoin_packages')
          .select('name, wacoins, bonus_wacoins, price_cop')
          .eq('id', meta.item_id)
          .maybeSingle()

        const coins = pack ? Number(pack.wacoins) + Number(pack.bonus_wacoins || 0) : Number(meta.wacoins || 0)
        if (coins > 0) {
          await supabase
            .from('profiles')
            .update({ wacoin_balance: (prof.wacoin_balance || 0) + coins, updated_at: new Date().toISOString() })
            .eq('id', prof.id)

          await supabase.from('wacoin_transactions').insert({
            user_id: prof.id,
            amount: coins,
            type: 'purchase',
            description: `Compra ${pack?.name || meta.item_id} (Square ${environment})`,
          })

          await supabase.from('subscriptions').insert({
            user_id: prof.id,
            provider: 'square',
            external_payment_id: paymentId,
            merchant_id: merchantId,
            environment,
            plan: 'free',
            amount_cop: pack?.price_cop || meta.amount_cop || 0,
            status: 'active',
          })
        }
      } else {
        const { data: plan } = await supabase
          .from('subscription_plans')
          .select('id, name, duration_days, included_wacoins, price_cop')
          .eq('id', meta.item_id)
          .maybeSingle()

        if (plan) {
          const nextEnd = new Date()
          nextEnd.setDate(nextEnd.getDate() + (plan.duration_days || 30))

          await supabase
            .from('profiles')
            .update({
              plan: plan.id,
              plan_expires_at: nextEnd.toISOString(),
              wacoin_balance: (prof.wacoin_balance || 0) + (plan.included_wacoins || 0),
              updated_at: new Date().toISOString(),
            })
            .eq('id', prof.id)

          await supabase.from('subscriptions').insert({
            user_id: prof.id,
            provider: 'square',
            external_payment_id: paymentId,
            external_customer_id: (payment.customer_id as string) || null,
            merchant_id: merchantId,
            environment,
            plan: plan.id,
            amount_cop: plan.price_cop || meta.amount_cop || 0,
            status: 'active',
            current_period_end: nextEnd.toISOString(),
          })

          if (plan.included_wacoins > 0) {
            await supabase.from('wacoin_transactions').insert({
              user_id: prof.id,
              amount: plan.included_wacoins,
              type: 'subscription_credit',
              description: `Créditos Plan ${plan.name} (Square ${environment})`,
            })
          }
        }
      }
    }

    // 2. REFUNDS (refund.created / refund.updated)
    else if (eventType === 'refund.created' || eventType === 'refund.updated') {
      const refund = dataObject.refund as Record<string, unknown> | undefined
      if (refund?.status === 'COMPLETED' && refund.payment_id) {
        const paymentId = refund.payment_id as string
        const { data: sub } = await supabase
          .from('subscriptions')
          .select('id, user_id, plan')
          .eq('external_payment_id', paymentId)
          .maybeSingle()

        if (sub) {
          await supabase
            .from('subscriptions')
            .update({ status: 'canceled', updated_at: new Date().toISOString() })
            .eq('id', sub.id)

          if (sub.plan && sub.plan !== 'free') {
            await supabase
              .from('profiles')
              .update({ plan: 'free', plan_expires_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .eq('id', sub.user_id)
          }

          await supabase.from('wacoin_transactions').insert({
            user_id: sub.user_id,
            amount: 0,
            type: 'refund',
            description: `Reembolso Square procesado (${paymentId.slice(0, 8)}...)`,
          })
        }
      }
    }

    // 3. INVOICES (invoice.payment_made / invoice.payment_failed / invoice.canceled)
    else if (eventType.startsWith('invoice.')) {
      const invoice = dataObject.invoice as Record<string, unknown> | undefined
      const subId = invoice?.subscription_id as string | undefined
      if (subId) {
        const nextStatus =
          eventType === 'invoice.payment_made'
            ? 'active'
            : eventType === 'invoice.payment_failed'
            ? 'past_due'
            : eventType === 'invoice.canceled'
            ? 'canceled'
            : null

        if (nextStatus) {
          await supabase
            .from('subscriptions')
            .update({ status: nextStatus, updated_at: new Date().toISOString() })
            .eq('external_subscription_id', subId)
        }
      }
    }

    // 4. SUBSCRIPTIONS (subscription.created / subscription.updated)
    else if (eventType === 'subscription.created' || eventType === 'subscription.updated') {
      const subObj = dataObject.subscription as Record<string, unknown> | undefined
      const extSubId = subObj?.id as string | undefined
      const sqStatus = subObj?.status as string | undefined
      if (extSubId && sqStatus) {
        const mappedStatus =
          sqStatus === 'ACTIVE'
            ? 'active'
            : sqStatus === 'PAUSED'
            ? 'past_due'
            : sqStatus === 'CANCELED' || sqStatus === 'DEACTIVATED'
            ? 'canceled'
            : 'pending'

        const { data: localSub } = await supabase
          .from('subscriptions')
          .select('id, user_id')
          .eq('external_subscription_id', extSubId)
          .maybeSingle()

        if (localSub) {
          await supabase
            .from('subscriptions')
            .update({ status: mappedStatus, updated_at: new Date().toISOString() })
            .eq('id', localSub.id)

          if (mappedStatus === 'canceled') {
            await supabase
              .from('profiles')
              .update({ plan: 'free', plan_expires_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .eq('id', localSub.user_id)
          }
        }
      }
    }

    await supabase
      .from('square_webhook_events')
      .update({ status: 'processed', processed_at: new Date().toISOString() })
      .eq('event_id', eventId)

    console.log(`[square-webhook] Processed ${eventType} (${eventId}) [${environment}]`)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Processing error'
    console.error(`[square-webhook] Failed ${eventType} (${eventId}): ${msg}`)
    await supabase
      .from('square_webhook_events')
      .update({ status: 'failed', error_summary: msg.slice(0, 240), processed_at: new Date().toISOString() })
      .eq('event_id', eventId)
  }
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return jsonRes({ error: 'Method Not Allowed' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const rawBody = await req.text()
    const signatureHeader = req.headers.get('x-square-hmacsha256-signature')

    let payload: Record<string, unknown>
    try {
      payload = JSON.parse(rawBody)
    } catch {
      return jsonRes({ error: 'Invalid JSON payload' }, 400)
    }

    const eventId = payload.event_id as string | undefined
    const eventType = (payload.type as string | undefined) || 'unknown'
    const eventCreatedAt = payload.created_at as string | undefined
    const merchantId = (payload.merchant_id as string | undefined) || null
    const dataObj = ((payload.data as Record<string, unknown> | undefined)?.object as Record<string, unknown> | undefined) || {}

    if (!eventId) {
      return jsonRes({ error: 'Missing event_id' }, 400)
    }

    // Load Square settings from backend to validate location and environment
    const { data: settings } = await supabase
      .from('app_settings')
      .select('payment_mode, square_location_id, square_production_location_id')
      .eq('id', 1)
      .maybeSingle()

    const sandboxLoc = settings?.square_location_id || Deno.env.get('SQUARE_LOCATION_ID')
    const prodLoc = settings?.square_production_location_id || Deno.env.get('SQUARE_PRODUCTION_LOCATION_ID')
    const incomingLocationId = extractLocationId(dataObj)

    const environment = resolveEnvironmentFromLocation({
      locationId: incomingLocationId,
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
      fallbackMode: settings?.payment_mode,
    })

    // Select environment-specific Signature Key & Notification URL
    const signatureKey = environment === 'production'
      ? (Deno.env.get('SQUARE_PRODUCTION_WEBHOOK_SIGNATURE_KEY') || Deno.env.get('SQUARE_WEBHOOK_SIGNATURE_KEY'))
      : (Deno.env.get('SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY') || Deno.env.get('SQUARE_WEBHOOK_SIGNATURE_KEY'))

    const notificationUrl = environment === 'production'
      ? (Deno.env.get('SQUARE_PRODUCTION_WEBHOOK_URL') || Deno.env.get('SQUARE_WEBHOOK_URL') || `${supabaseUrl}/functions/v1/square-webhook`)
      : (Deno.env.get('SQUARE_SANDBOX_WEBHOOK_URL') || Deno.env.get('SQUARE_WEBHOOK_URL') || `${supabaseUrl}/functions/v1/square-webhook`)

    // 1. Validate HMAC-SHA256 signature
    const sigValid = await verifySquareSignature({
      signatureHeader,
      signatureKey,
      notificationUrl,
      rawBody,
    })

    if (!sigValid) {
      console.warn(`[square-webhook] Invalid signature rejected for event ${eventId} [${environment}]`)
      return jsonRes({ error: 'Unauthorized: invalid Square signature' }, 401)
    }

    // 2. Anti-replay timestamp validation (5 min window)
    if (!isEventTimestampValid(eventCreatedAt)) {
      console.warn(`[square-webhook] Replay/stale timestamp rejected for event ${eventId}`)
      return jsonRes({ error: 'Rejected: stale or invalid event timestamp' }, 401)
    }

    // 3. Validate location belongs to configured merchant environment
    if (!isAuthorizedLocation({
      locationId: incomingLocationId,
      environment,
      sandboxLocationId: sandboxLoc,
      productionLocationId: prodLoc,
    })) {
      console.warn(`[square-webhook] Unauthorized location_id for event ${eventId} [${environment}]`)
      return jsonRes({ error: 'Forbidden: unrecognized location_id' }, 403)
    }

    const entityId = extractEntityId(eventType, dataObj)

    // 4. Atomic Idempotency check via primary key insert
    const { error: insertErr } = await supabase
      .from('square_webhook_events')
      .insert({
        event_id: eventId,
        event_type: eventType,
        merchant_id: merchantId,
        location_id: incomingLocationId,
        environment,
        entity_id: entityId,
        event_created_at: eventCreatedAt || new Date().toISOString(),
        status: 'processing',
      })

    if (insertErr) {
      if (insertErr.code === '23505') {
        console.log(`[square-webhook] Duplicate event ignored: ${eventId}`)
        return jsonRes({ received: true, duplicate: true }, 200)
      }
      throw insertErr
    }

    // 5. Respond quickly to Square and persist processing in background
    const task = processSquareEvent(supabase, {
      eventId,
      eventType,
      eventCreatedAt: eventCreatedAt || new Date().toISOString(),
      environment,
      merchantId,
      entityId,
      dataObject: dataObj,
    })

    if (typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function') {
      EdgeRuntime.waitUntil(task)
    } else {
      await task
    }

    return jsonRes({ received: true, event_id: eventId, environment }, 200)
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Internal server error'
    console.error(`[square-webhook] Fatal error: ${msg}`)
    return jsonRes({ error: 'Webhook processing error' }, 500)
  }
})
