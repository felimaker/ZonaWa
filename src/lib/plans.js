export const MASTER_USER_ID = '86d4e6b9-6851-4f5d-b26e-3212af439531'
export const SUPERADMIN_EMAIL = 'zonadinero@gmail.com'

export const FREE_TRIAL_PLAN = {
  id: 'free',
  name: 'Prueba Gratuita',
  priceCop: 0,
  priceLabel: '$0 COP',
  period: '7 días',
  maxNumbers: 1,
  maxBots: 1,
  features: [
    '1 número de WhatsApp',
    '1 bot de IA activo',
    'Todos los proveedores BYOK',
    'Vigencia de 7 días calendario',
  ],
}

export const PAID_PLANS_CO = [
  {
    id: 'starter',
    name: 'Emprendedor',
    priceCop: 49000,
    priceLabel: '$49.000',
    currency: 'COP / mes',
    maxNumbers: 2,
    maxBots: 2,
    badge: null,
    features: [
      '2 números de WhatsApp',
      '2 bots de IA activos',
      'Handoff humano inteligente',
      'Dashboard de consumo en vivo',
    ],
  },
  {
    id: 'growth',
    name: 'Crecimiento',
    priceCop: 119000,
    priceLabel: '$119.000',
    currency: 'COP / mes',
    maxNumbers: 4,
    maxBots: 4,
    badge: 'Recomendado',
    features: [
      '4 números de WhatsApp',
      '4 bots de IA activos',
      'CRM Link API + Webhooks HMAC',
      'Soporte prioritario',
    ],
  },
  {
    id: 'scale',
    name: 'Empresarial',
    priceCop: 249000,
    priceLabel: '$249.000',
    currency: 'COP / mes',
    maxNumbers: 6,
    maxBots: 6,
    badge: 'Máxima capacidad',
    features: [
      '6 números de WhatsApp',
      '6 bots de IA activos',
      'Orquestación Multi-IA sin límites de mensajes',
      'Acompañamiento dedicado',
    ],
  },
]

export function getPlanInfo(planId) {
  if (!planId || planId === 'free' || planId === 'basic') return FREE_TRIAL_PLAN
  if (planId === 'gold') return PAID_PLANS_CO[1]
  if (planId === 'premium') return PAID_PLANS_CO[2]
  return PAID_PLANS_CO.find((p) => p.id === planId) || FREE_TRIAL_PLAN
}

export function getTrialOrPlanStatus(profile) {
  if (!profile) {
    return { daysRemaining: 7, isExpired: false, isFree: true, expiryDate: null }
  }
  const isFree = !profile.plan || profile.plan === 'free' || profile.plan === 'basic'
  const rawDate = profile.plan_expires_at || profile.trial_ends_at
  if (!rawDate) {
    return { daysRemaining: isFree ? 7 : 30, isExpired: false, isFree, expiryDate: null }
  }
  const expiry = new Date(rawDate)
  const diffMs = expiry.getTime() - Date.now()
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)))
  const isExpired = profile.role !== 'superadmin' && diffMs <= 0
  return { daysRemaining, isExpired, isFree, expiryDate: expiry }
}

export function isSuperadminUser(user, profile) {
  return (
    user?.id === MASTER_USER_ID &&
    user?.email?.toLowerCase() === SUPERADMIN_EMAIL &&
    profile?.role === 'superadmin'
  )
}
