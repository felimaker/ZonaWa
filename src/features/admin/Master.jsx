import { useEffect, useState, useCallback } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/useAuthContext'
import { useToast } from '../../components/useToastContext'
import { supabase } from '../../lib/supabase'
import { getPlanInfo, isSuperadminUser } from '../../lib/plans'
import MetricCard from '../../components/MetricCard'
import MasterUsersTab from './MasterUsersTab'
import MasterBillingTab from './MasterBillingTab'
import MasterTicketsTab from './MasterTicketsTab'
import MasterConfigTab from './MasterConfigTab'
import {
  ShieldCheck, Users, CreditCard, Settings, Loader2, Coins, Layers,
  LifeBuoy, Activity, Receipt, RefreshCw, Bot, DollarSign
} from 'lucide-react'

export default function Master() {
  const { user, profile } = useAuth()
  const { toast } = useToast()

  const [tab, setTab] = useState('overview') // 'overview' | 'users' | 'subscriptions' | 'payments' | 'tickets' | 'plans' | 'packages' | 'settings'
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [manualSubModal, setManualSubModal] = useState(false)

  const [users, setUsers] = useState([])
  const [plans, setPlans] = useState([])
  const [packages, setPackages] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [transactions, setTransactions] = useState([])
  const [webhookEvents, setWebhookEvents] = useState([])
  const [tickets, setTickets] = useState([])
  const [usageLogs, setUsageLogs] = useState([])

  const [settings, setSettings] = useState({
    google_auth_enabled: false,
    registration_enabled: true,
    maintenance_mode: false,
    payment_provider: 'square',
    payment_mode: 'sandbox',
    square_application_id: '',
    square_location_id: '',
    square_production_application_id: '',
    square_production_location_id: '',
    stripe_publishable_key: '',
    free_trial_days: 7,
    wacoin_cost_per_message: 1,
    require_wacoins_for_bot: true,
  })

  const allowed = isSuperadminUser(user, profile)

  const loadData = useCallback(async () => {
    if (!allowed) return
    setLoading(true)
    try {
      const [
        settingsRes,
        usersRes,
        numbersRes,
        plansRes,
        packsRes,
        subsRes,
        txRes,
        hooksRes,
        ticketsRes,
        usageRes,
      ] = await Promise.all([
        supabase.from('app_settings').select('*').eq('id', 1).single(),
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('whatsapp_numbers').select('id, user_id, bot_enabled, status'),
        supabase.from('subscription_plans').select('*').order('sort_order', { ascending: true }),
        supabase.from('wacoin_packages').select('*').order('sort_order', { ascending: true }),
        supabase.from('subscriptions').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('wacoin_transactions').select('*').order('created_at', { ascending: false }).limit(250),
        supabase.from('square_webhook_events').select('*').order('created_at', { ascending: false }).limit(100),
        supabase.from('support_tickets').select('*').order('last_message_at', { ascending: false }).limit(200),
        supabase.from('usage_logs').select('id, user_id, provider, model, total_tokens, estimated_cost, created_at').order('created_at', { ascending: false }).limit(150),
      ])

      if (settingsRes.data) setSettings(settingsRes.data)
      setPlans(plansRes.data || [])
      setPackages(packsRes.data || [])
      setSubscriptions(subsRes.data || [])
      setTransactions(txRes.data || [])
      setWebhookEvents(hooksRes.data || [])
      setTickets(ticketsRes.data || [])
      setUsageLogs(usageRes.data || [])

      const numsByUser = {}
      for (const n of numbersRes.data || []) {
        if (!numsByUser[n.user_id]) numsByUser[n.user_id] = { total: 0, active: 0 }
        numsByUser[n.user_id].total += 1
        if (n.bot_enabled) numsByUser[n.user_id].active += 1
      }

      setUsers(
        (usersRes.data || []).map((u) => ({
          ...u,
          numbersCount: numsByUser[u.id]?.total || 0,
          activeBotsCount: numsByUser[u.id]?.active || 0,
        }))
      )
    } catch (err) {
      toast({ message: 'Error al cargar Master: ' + err.message, type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [allowed, toast])

  useEffect(() => {
    if (!allowed) return
    const timer = setTimeout(() => { loadData() }, 0)
    return () => clearTimeout(timer)
  }, [allowed, loadData])

  if (!allowed) {
    return <Navigate to="/dashboard" replace />
  }

  async function handleAddDays(targetUserId, days) {
    const numDays = parseInt(days, 10)
    if (!numDays || numDays <= 0) {
      toast({ message: 'Ingresa una cantidad válida de días', type: 'warning' })
      return
    }
    setBusyId(targetUserId)
    try {
      const { error } = await supabase.rpc('admin_add_user_days', {
        target_user_id: targetUserId,
        extra_days: numDays,
      })
      if (error) throw error
      toast({ message: `Se agregaron +${numDays} días al usuario`, type: 'success' })
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleSetExactExpiry(targetUserId, isoDate) {
    setBusyId(targetUserId)
    try {
      const { error } = await supabase.rpc('admin_set_user_expiry', {
        target_user_id: targetUserId,
        new_expiry: isoDate,
      })
      if (error) throw error
      toast({ message: 'Fecha de expiración actualizada', type: 'success' })
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleAddCoins(targetUserId, coins) {
    const amount = parseInt(coins, 10)
    if (!amount) {
      toast({ message: 'Ingresa una cantidad válida de WaCoins', type: 'warning' })
      return
    }
    setBusyId(targetUserId)
    try {
      const { error } = await supabase.rpc('admin_add_wacoins', {
        target_user_id: targetUserId,
        extra_wacoins: amount,
        reason: `Ajuste manual Master (${amount > 0 ? '+' : ''}${amount} WaCoins)`,
      })
      if (error) throw error
      toast({ message: `Saldo actualizado (${amount > 0 ? '+' : ''}${amount} WaCoins)`, type: 'success' })
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleChangePlan(targetUserId, newPlan) {
    setBusyId(targetUserId)
    try {
      const planObj = plans.find((p) => p.id === newPlan)
      const updates = {
        plan: newPlan,
        updated_at: new Date().toISOString(),
      }
      if (newPlan === 'free') {
        updates.plan_expires_at = null
      } else {
        const nextEnd = new Date()
        nextEnd.setDate(nextEnd.getDate() + (planObj?.duration_days || 30))
        updates.plan_expires_at = nextEnd.toISOString()
      }
      const { error } = await supabase.from('profiles').update(updates).eq('id', targetUserId)
      if (error) throw error
      toast({ message: `Plan actualizado a ${planObj?.name || getPlanInfo(newPlan).name}`, type: 'success' })
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleToggleSuspend(u) {
    if (u.id === user.id) return
    setBusyId(u.id)
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_suspended: !u.is_suspended, updated_at: new Date().toISOString() })
        .eq('id', u.id)
      if (error) throw error
      toast({ message: u.is_suspended ? 'Usuario reactivado' : 'Usuario suspendido', type: 'info' })
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleGrantManualSub(form) {
    setBusyId('manual-sub')
    try {
      const { error } = await supabase.rpc('admin_grant_manual_subscription', {
        target_user_id: form.userId,
        new_plan: form.plan,
        duration_days: Number(form.durationDays) || 30,
        amount_cop: Number(form.amountCop) || 0,
        grant_included_wacoins: Boolean(form.grantCoins),
        notes: form.notes || 'Activación manual Master',
      })
      if (error) throw error
      toast({ message: 'Suscripción manual activada correctamente', type: 'success' })
      setManualSubModal(false)
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleUpdateSubStatus(subId, newStatus) {
    setBusyId(subId)
    try {
      const { error } = await supabase
        .from('subscriptions')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', subId)
      if (error) throw error
      toast({ message: `Suscripción marcada como ${newStatus}`, type: 'success' })
      await loadData()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleSavePlan(plan) {
    setBusyId(plan.id)
    try {
      const { error } = await supabase
        .from('subscription_plans')
        .update({
          name: plan.name,
          description: plan.description,
          price_cop: Number(plan.price_cop) || 0,
          price_usd_cents: Number(plan.price_usd_cents) || 0,
          included_wacoins: Number(plan.included_wacoins) || 0,
          max_numbers: Math.max(1, Number(plan.max_numbers) || 1),
          max_bots: Math.max(1, Number(plan.max_bots) || 1),
          duration_days: Math.max(1, Number(plan.duration_days) || 30),
          is_active: plan.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', plan.id)
      if (error) throw error
      toast({ message: `Plan "${plan.name}" actualizado`, type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function handleSavePackage(pack) {
    setBusyId(pack.id)
    try {
      const { error } = await supabase
        .from('wacoin_packages')
        .update({
          name: pack.name,
          wacoins: Math.max(1, Number(pack.wacoins) || 100),
          bonus_wacoins: Math.max(0, Number(pack.bonus_wacoins) || 0),
          price_cop: Math.max(0, Number(pack.price_cop) || 0),
          price_usd_cents: Math.max(100, Number(pack.price_usd_cents) || 500),
          is_active: pack.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq('id', pack.id)
      if (error) throw error
      toast({ message: `Paquete "${pack.name}" actualizado`, type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function saveGlobalSettings(e) {
    e.preventDefault()
    setSavingSettings(true)
    try {
      const { error } = await supabase
        .from('app_settings')
        .update({
          google_auth_enabled: settings.google_auth_enabled,
          registration_enabled: settings.registration_enabled,
          maintenance_mode: settings.maintenance_mode,
          payment_provider: settings.payment_provider,
          payment_mode: settings.payment_mode,
          square_application_id: settings.square_application_id,
          square_location_id: settings.square_location_id,
          square_production_application_id: settings.square_production_application_id,
          square_production_location_id: settings.square_production_location_id,
          stripe_publishable_key: settings.stripe_publishable_key,
          free_trial_days: Number(settings.free_trial_days) || 7,
          wacoin_cost_per_message: Math.max(0, Number(settings.wacoin_cost_per_message) || 1),
          require_wacoins_for_bot: settings.require_wacoins_for_bot,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1)

      if (error) throw error
      toast({ message: 'Configuración global guardada correctamente', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setSavingSettings(false)
    }
  }

  // Operational KPIs
  const activeSubsCount = subscriptions.filter((s) => s.status === 'active').length
  const totalRevenueCop = subscriptions
    .filter((s) => s.status === 'active')
    .reduce((acc, s) => acc + Number(s.amount_cop || 0), 0)
  const openTicketsCount = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length
  const totalActiveBots = users.reduce((acc, u) => acc + (u.activeBotsCount || 0), 0)
  const totalTokensRecent = usageLogs.reduce((acc, l) => acc + Number(l.total_tokens || 0), 0)
  const totalCoinsCirculation = users.reduce((acc, u) => acc + Number(u.wacoin_balance || 0), 0)

  return (
    <div className="page">
      <div className="page-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 className="page-title">
            <ShieldCheck size={24} className="inline mr-2 text-primary" />
            Master — Control Operativo
          </h1>
          <p className="page-subtitle">
            Control interno de usuarios, suscripciones, pagos, soporte y flujo de datos ·{' '}
            <span className="font-mono">{user?.email}</span>
          </p>
        </div>

        <button type="button" className="btn-secondary btn-sm" onClick={loadData} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Actualizar
        </button>
      </div>

      <div className="number-tabs" style={{ flexWrap: 'wrap' }}>
        <button type="button" className={`number-tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>
          <Activity size={15} /> Resumen & Flujo
        </button>
        <button type="button" className={`number-tab ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>
          <Users size={15} /> Usuarios ({users.length})
        </button>
        <button type="button" className={`number-tab ${tab === 'subscriptions' ? 'active' : ''}`} onClick={() => setTab('subscriptions')}>
          <CreditCard size={15} /> Suscripciones ({subscriptions.length})
        </button>
        <button type="button" className={`number-tab ${tab === 'payments' ? 'active' : ''}`} onClick={() => setTab('payments')}>
          <Receipt size={15} /> Pagos & Webhooks
        </button>
        <button type="button" className={`number-tab ${tab === 'tickets' ? 'active' : ''}`} onClick={() => setTab('tickets')}>
          <LifeBuoy size={15} /> Soporte ({openTicketsCount} abiertos)
        </button>
        <button type="button" className={`number-tab ${tab === 'plans' ? 'active' : ''}`} onClick={() => setTab('plans')}>
          <Layers size={15} /> Planes
        </button>
        <button type="button" className={`number-tab ${tab === 'packages' ? 'active' : ''}`} onClick={() => setTab('packages')}>
          <Coins size={15} /> Paquetes WC
        </button>
        <button type="button" className={`number-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          <Settings size={15} /> Config Global
        </button>
      </div>

      {loading ? (
        <div className="loading-state"><Loader2 size={32} className="spin" /> Cargando módulo Master…</div>
      ) : tab === 'overview' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="metrics-grid">
            <MetricCard icon={Users} label="Usuarios Registrados" value={users.length} sub={`${totalActiveBots} bots activos`} color="primary" />
            <MetricCard icon={CreditCard} label="Suscripciones Activas" value={activeSubsCount} sub={`${subscriptions.length} históricas`} color="accent" />
            <MetricCard icon={DollarSign} label="Ingresos Activos" value={`$${totalRevenueCop.toLocaleString('es-CO')}`} sub="COP registrados" color="primary" />
            <MetricCard icon={LifeBuoy} label="Tickets Abiertos" value={openTicketsCount} sub={`${tickets.length} totales`} color={openTicketsCount > 0 ? 'warning' : 'primary'} />
          </div>

          <div className="form-row">
            <div className="glass-card">
              <div className="card-header">
                <h3><Bot size={16} /> Flujo Reciente de IA ({usageLogs.length} eventos)</h3>
                <span className="status-badge info font-mono">{totalTokensRecent.toLocaleString('es-CO')} tokens</span>
              </div>
              <div className="table-responsive">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Proveedor / Modelo</th>
                      <th className="text-right">Tokens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usageLogs.slice(0, 8).map((l) => (
                      <tr key={l.id}>
                        <td className="text-xs font-mono">{new Date(l.created_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}</td>
                        <td className="text-xs font-mono">{l.provider} · {l.model}</td>
                        <td className="text-right font-mono text-xs">{Number(l.total_tokens || 0).toLocaleString('es-CO')}</td>
                      </tr>
                    ))}
                    {usageLogs.length === 0 && (
                      <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-3)' }}>Sin flujo de IA reciente.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="glass-card">
              <div className="card-header">
                <h3><Coins size={16} /> Economía WaCoin & Tickets</h3>
                <span className="status-badge connected font-mono">{totalCoinsCirculation.toLocaleString('es-CO')} WC en circulación</span>
              </div>
              <div className="table-responsive">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Asunto</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickets.slice(0, 8).map((t) => (
                      <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setTab('tickets')}>
                        <td className="font-mono text-xs">#{t.ticket_number}</td>
                        <td className="text-xs font-semibold">{t.subject}</td>
                        <td><span className={`status-badge ${t.status === 'open' ? 'warning' : 'info'}`}>{t.status}</span></td>
                      </tr>
                    ))}
                    {tickets.length === 0 && (
                      <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-3)' }}>Sin tickets pendientes.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : tab === 'users' ? (
        <MasterUsersTab
          currentUserId={user.id}
          users={users}
          plans={plans}
          subscriptions={subscriptions}
          transactions={transactions}
          busyId={busyId}
          onAddDays={handleAddDays}
          onAddCoins={handleAddCoins}
          onChangePlan={handleChangePlan}
          onToggleSuspend={handleToggleSuspend}
          onSetExactExpiry={handleSetExactExpiry}
          onOpenManualSub={() => {
            setTab('subscriptions')
            setManualSubModal(true)
          }}
        />
      ) : tab === 'subscriptions' || tab === 'payments' ? (
        <MasterBillingTab
          mode={tab}
          users={users}
          plans={plans}
          subscriptions={subscriptions}
          transactions={transactions}
          webhookEvents={webhookEvents}
          busyId={busyId}
          manualSubModal={manualSubModal}
          setManualSubModal={setManualSubModal}
          onGrantManualSub={handleGrantManualSub}
          onUpdateSubStatus={handleUpdateSubStatus}
        />
      ) : tab === 'tickets' ? (
        <MasterTicketsTab
          masterUserId={user.id}
          tickets={tickets}
          users={users}
          plans={plans}
          busyId={busyId}
          onReload={loadData}
          onAddDays={handleAddDays}
          onAddCoins={handleAddCoins}
          onChangePlan={handleChangePlan}
        />
      ) : (
        <MasterConfigTab
          tab={tab}
          plans={plans}
          setPlans={setPlans}
          packages={packages}
          setPackages={setPackages}
          settings={settings}
          setSettings={setSettings}
          busyId={busyId}
          savingSettings={savingSettings}
          onSavePlan={handleSavePlan}
          onSavePackage={handleSavePackage}
          onSaveSettings={saveGlobalSettings}
        />
      )}
    </div>
  )
}
