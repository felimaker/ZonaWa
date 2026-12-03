import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/useAuthContext'
import { useToast } from '../../components/useToastContext'
import { supabase } from '../../lib/supabase'
import { getPlanInfo, getTrialOrPlanStatus } from '../../lib/plans'
import { CreditCard, CheckCircle2, Clock, Sparkles, Loader2, ShieldCheck, Coins } from 'lucide-react'

function formatCop(value) {
  return '$' + Number(value || 0).toLocaleString('es-CO')
}

export default function Billing() {
  const { user, profile } = useAuth()
  const { toast } = useToast()
  const [settings, setSettings] = useState(null)
  const [plans, setPlans] = useState([])
  const [packages, setPackages] = useState([])
  const [transactions, setTransactions] = useState([])
  const [loadingItemId, setLoadingItemId] = useState(null)

  useEffect(() => {
    Promise.all([
      supabase.rpc('get_public_app_settings').maybeSingle(),
      supabase.from('subscription_plans').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      supabase.from('wacoin_packages').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
      user
        ? supabase.from('wacoin_transactions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(8)
        : Promise.resolve({ data: [] }),
    ]).then(([sRes, pRes, pkRes, txRes]) => {
      if (sRes.data) setSettings(sRes.data)
      setPlans(pRes.data || [])
      setPackages(pkRes.data || [])
      setTransactions(txRes.data || [])
    })
  }, [user])

  const currentPlan = getPlanInfo(profile?.plan)
  const trialStatus = getTrialOrPlanStatus(profile)
  const paidPlans = plans.filter((p) => p.id !== 'free')

  async function startCheckout(kind, itemId) {
    if (!settings || settings.payment_provider === 'none') {
      toast({
        message: 'Pagos en línea en activación. Contacta al administrador para recargar o activar tu plan.',
        type: 'info',
      })
      return
    }

    setLoadingItemId(itemId)
    try {
      const { data, error } = await supabase.functions.invoke('payment-checkout', {
        body: { kind, itemId },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      if (data?.checkoutUrl) {
        window.location.assign(data.checkoutUrl)
      } else {
        toast({ message: 'No se recibió URL de pago de la pasarela.', type: 'error' })
      }
    } catch (err) {
      toast({ message: err.message || 'No se pudo iniciar el pago', type: 'error' })
    } finally {
      setLoadingItemId(null)
    }
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Planes, Suscripción y WaCoins</h1>
          <p className="page-subtitle">Paga tu suscripción mensual o recarga créditos WaCoin directamente con tarjeta</p>
        </div>
        <div className="status-badge connected font-mono">
          <Coins size={14} /> Saldo: {profile?.wacoin_balance ?? 0} WaCoins
        </div>
      </div>

      {/* Estado actual */}
      <div className="glass-card">
        <div className="banner-content">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Clock size={22} className={trialStatus.isExpired ? 'warn-text' : 'text-primary'} />
            <div>
              <h3 style={{ fontSize: '1rem' }}>
                {trialStatus.isFree
                  ? trialStatus.isExpired
                    ? 'Tu prueba gratuita de 7 días ha expirado'
                    : `Prueba Gratuita activa: ${trialStatus.daysRemaining} día(s) restantes`
                  : `Plan ${currentPlan.name} activo (${trialStatus.daysRemaining} días restantes)`}
              </h3>
              <p className="card-description">
                Saldo disponible: <strong className="font-mono">{profile?.wacoin_balance ?? 0} WaCoins</strong> ·
                Consumo actual: <strong className="font-mono">{settings?.wacoin_cost_per_message ?? 1} WC</strong> por respuesta IA.
              </p>
            </div>
          </div>
          <span className="status-badge info">
            <ShieldCheck size={13} />{' '}
            {settings?.payment_provider === 'square'
              ? `Square (${settings.payment_mode})`
              : settings?.payment_provider === 'stripe'
              ? `Stripe (${settings.payment_mode})`
              : 'Activación manual'}
          </span>
        </div>
      </div>

      {/* 3 Planes Mensuales */}
      <div>
        <h2 className="section-title">Suscripciones Mensuales (Colombia)</h2>
        <div className="landing-steps-grid">
          {paidPlans.map((plan) => {
            const isCurrent = profile?.plan === plan.id && !trialStatus.isExpired
            const feats = Array.isArray(plan.features) ? plan.features : []
            return (
              <div key={plan.id} className={`glass-card billing-plan-card ${plan.badge === 'Recomendado' ? 'featured' : ''}`}>
                <div className="card-header">
                  <h3>{plan.name}</h3>
                  {plan.badge && <span className="status-badge connected"><Sparkles size={12} /> {plan.badge}</span>}
                </div>

                <div className="billing-price-row">
                  <span className="billing-price">{formatCop(plan.price_cop)}</span>
                  <span className="billing-currency">COP / mes (${(plan.price_usd_cents / 100).toFixed(0)} USD)</span>
                </div>

                <ul className="billing-features">
                  {feats.map((feat) => (
                    <li key={feat}>
                      <CheckCircle2 size={15} className="text-primary" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={isCurrent ? 'btn-secondary btn-block' : 'btn-primary btn-block'}
                  disabled={isCurrent || loadingItemId === plan.id}
                  onClick={() => startCheckout('plan', plan.id)}
                >
                  {loadingItemId === plan.id ? (
                    <><Loader2 size={16} className="spin" /> Conectando…</>
                  ) : isCurrent ? (
                    'Plan Actual'
                  ) : (
                    <><CreditCard size={16} /> Suscribirme con Tarjeta</>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Paquetes de Recarga de Créditos WaCoin */}
      <div>
        <h2 className="section-title"><Coins size={18} className="text-primary" /> Recargar Créditos WaCoin</h2>
        <div className="landing-steps-grid">
          {packages.map((pack) => {
            const totalCoins = Number(pack.wacoins) + Number(pack.bonus_wacoins || 0)
            return (
              <div key={pack.id} className="glass-card billing-plan-card">
                <div className="card-header">
                  <h3>{pack.name}</h3>
                  {pack.bonus_wacoins > 0 && (
                    <span className="status-badge info font-mono">+{pack.bonus_wacoins} Bono</span>
                  )}
                </div>

                <div className="billing-price-row">
                  <span className="billing-price">{totalCoins.toLocaleString('es-CO')}</span>
                  <span className="billing-currency">WaCoins</span>
                </div>

                <p className="card-description font-mono">
                  {formatCop(pack.price_cop)} COP (${(pack.price_usd_cents / 100).toFixed(2)} USD)
                </p>

                <button
                  type="button"
                  className="btn-outline btn-block"
                  disabled={loadingItemId === pack.id}
                  onClick={() => startCheckout('wacoin_pack', pack.id)}
                >
                  {loadingItemId === pack.id ? (
                    <><Loader2 size={16} className="spin" /> Conectando…</>
                  ) : (
                    <><CreditCard size={16} /> Comprar {totalCoins} WaCoins</>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Historial de Movimientos de Créditos */}
      {transactions.length > 0 && (
        <div className="glass-card usage-table-card">
          <h2 className="section-title">Últimos Movimientos de WaCoins</h2>
          <div className="table-responsive">
            <table className="usage-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Descripción</th>
                  <th className="text-right">WaCoins</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="font-mono text-xs">{new Date(tx.created_at).toLocaleString('es-CO')}</td>
                    <td><span className="status-badge info">{tx.type}</span></td>
                    <td>{tx.description}</td>
                    <td className={`text-right font-mono font-semibold ${tx.amount >= 0 ? 'text-success' : 'warn-text'}`}>
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} WC
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
