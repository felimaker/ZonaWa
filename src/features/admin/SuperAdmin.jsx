import { useEffect, useState, useCallback } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/useAuthContext'
import { useToast } from '../../components/useToastContext'
import { supabase } from '../../lib/supabase'
import { getPlanInfo, getTrialOrPlanStatus, isSuperadminUser } from '../../lib/plans'
import {
  ShieldCheck, Users, CreditCard, Settings, Save, Loader2,
  Plus, Search, Ban, CheckCircle2, Clock, Coins, Layers
} from 'lucide-react'

export default function SuperAdmin() {
  const { user, profile } = useAuth()
  const { toast } = useToast()

  const [tab, setTab] = useState('users') // 'users' | 'plans' | 'packages' | 'settings'
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [users, setUsers] = useState([])
  const [plans, setPlans] = useState([])
  const [packages, setPackages] = useState([])
  const [search, setSearch] = useState('')
  const [customDays, setCustomDays] = useState({})
  const [customCoins, setCustomCoins] = useState({})
  const [busyId, setBusyId] = useState(null)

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
      const [settingsRes, usersRes, numbersRes, plansRes, packsRes] = await Promise.all([
        supabase.from('app_settings').select('*').eq('id', 1).single(),
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('whatsapp_numbers').select('id, user_id, bot_enabled'),
        supabase.from('subscription_plans').select('*').order('sort_order', { ascending: true }),
        supabase.from('wacoin_packages').select('*').order('sort_order', { ascending: true }),
      ])

      if (settingsRes.data) setSettings(settingsRes.data)
      setPlans(plansRes.data || [])
      setPackages(packsRes.data || [])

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
      toast({ message: 'Error al cargar Superadmin: ' + err.message, type: 'error' })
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
        reason: `Ajuste manual Superadmin (${amount > 0 ? '+' : ''}${amount} WaCoins)`,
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

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase()
    return (
      !q ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.first_name || '').toLowerCase().includes(q) ||
      (u.last_name || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            <ShieldCheck size={24} className="inline mr-2 text-primary" />
            Panel Superadmin
          </h1>
          <p className="page-subtitle">
            Control total de ZonaWa, precios, créditos WaCoin y Square · <span className="font-mono">{user?.email}</span>
          </p>
        </div>
        <div className="number-tabs">
          <button type="button" className={`number-tab ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>
            <Users size={15} /> Usuarios y Créditos ({users.length})
          </button>
          <button type="button" className={`number-tab ${tab === 'plans' ? 'active' : ''}`} onClick={() => setTab('plans')}>
            <Layers size={15} /> Planes y Precios
          </button>
          <button type="button" className={`number-tab ${tab === 'packages' ? 'active' : ''}`} onClick={() => setTab('packages')}>
            <Coins size={15} /> Paquetes WaCoin
          </button>
          <button type="button" className={`number-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
            <Settings size={15} /> Auth, Créditos y Square
          </button>
        </div>
      </div>

      {loading ? (
        <div className="loading-state"><Loader2 size={32} className="spin" /> Cargando panel…</div>
      ) : tab === 'users' ? (
        <div className="glass-card">
          <div className="card-header" style={{ flexWrap: 'wrap' }}>
            <h2><Users size={18} /> Cuentas, Días de Prueba y Saldo WaCoin</h2>
            <div style={{ minWidth: '240px' }}>
              <input
                type="text"
                placeholder="Buscar por email o nombre…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="table-responsive">
            <table className="usage-table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Plan</th>
                  <th>Vigencia</th>
                  <th>WaCoins</th>
                  <th>Agregar Días</th>
                  <th>Agregar WaCoins</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const trial = getTrialOrPlanStatus(u)
                  const isSelf = u.id === user.id
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="font-semibold">{u.first_name} {u.last_name}</div>
                        <div className="text-xs font-mono" style={{ color: 'var(--text-2)' }}>{u.email || u.id}</div>
                        <div className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>
                          {u.numbersCount} líns · {u.activeBotsCount} bots
                        </div>
                      </td>
                      <td>
                        <select
                          value={u.plan || 'free'}
                          disabled={busyId === u.id || isSelf}
                          onChange={(e) => handleChangePlan(u.id, e.target.value)}
                          style={{ minWidth: '150px' }}
                        >
                          {plans.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {isSelf ? (
                          <span className="status-badge connected">Ilimitado</span>
                        ) : trial.isExpired ? (
                          <span className="status-badge error">Expirado</span>
                        ) : (
                          <span className="status-badge connected">
                            <Clock size={12} /> {trial.daysRemaining}d
                          </span>
                        )}
                      </td>
                      <td className="font-mono font-semibold text-primary">
                        {u.wacoin_balance ?? 0} WC
                      </td>
                      <td>
                        <div className="form-inline-row" style={{ flexWrap: 'nowrap' }}>
                          <button type="button" className="btn-secondary btn-xs" disabled={busyId === u.id} onClick={() => handleAddDays(u.id, 7)}>+7d</button>
                          <input
                            type="number"
                            min="1"
                            placeholder="Días"
                            value={customDays[u.id] || ''}
                            onChange={(e) => setCustomDays({ ...customDays, [u.id]: e.target.value })}
                            style={{ width: '64px', minHeight: '28px', padding: '4px 6px' }}
                          />
                          <button
                            type="button"
                            className="btn-primary btn-xs"
                            disabled={busyId === u.id || !customDays[u.id]}
                            onClick={() => handleAddDays(u.id, customDays[u.id])}
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="form-inline-row" style={{ flexWrap: 'nowrap' }}>
                          <button type="button" className="btn-secondary btn-xs" disabled={busyId === u.id} onClick={() => handleAddCoins(u.id, 500)}>+500</button>
                          <input
                            type="number"
                            placeholder="WC"
                            value={customCoins[u.id] || ''}
                            onChange={(e) => setCustomCoins({ ...customCoins, [u.id]: e.target.value })}
                            style={{ width: '68px', minHeight: '28px', padding: '4px 6px' }}
                          />
                          <button
                            type="button"
                            className="btn-primary btn-xs"
                            disabled={busyId === u.id || !customCoins[u.id]}
                            onClick={() => handleAddCoins(u.id, customCoins[u.id])}
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      </td>
                      <td>
                        {isSelf ? (
                          <span className="status-badge info">Superadmin</span>
                        ) : (
                          <button
                            type="button"
                            className={`btn-xs ${u.is_suspended ? 'btn-primary' : 'btn-danger-outline'}`}
                            disabled={busyId === u.id}
                            onClick={() => handleToggleSuspend(u)}
                          >
                            {u.is_suspended ? <><CheckCircle2 size={13} /> Activar</> : <><Ban size={13} /> Suspender</>}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-3)' }}>
                      <Search size={16} className="inline mr-2" /> Sin usuarios que coincidan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'plans' ? (
        <div className="numbers-grid">
          {plans.map((plan) => (
            <div key={plan.id} className="glass-card">
              <div className="card-header">
                <h3>{plan.name} <span className="text-xs font-mono">({plan.id})</span></h3>
                <span className={`status-badge ${plan.is_active ? 'connected' : 'error'}`}>
                  {plan.is_active ? 'Activo' : 'Oculto'}
                </span>
              </div>

              <div className="form-group">
                <label>Nombre visible</label>
                <input
                  type="text"
                  value={plan.name}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, name: e.target.value } : p))}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Precio COP</label>
                  <input
                    type="number"
                    value={plan.price_cop}
                    onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, price_cop: e.target.value } : p))}
                  />
                </div>
                <div className="form-group">
                  <label>Precio Square (USD cents)</label>
                  <input
                    type="number"
                    value={plan.price_usd_cents}
                    onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, price_usd_cents: e.target.value } : p))}
                  />
                  <small>${(Number(plan.price_usd_cents || 0) / 100).toFixed(2)} USD</small>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>WaCoins incluidos</label>
                  <input
                    type="number"
                    value={plan.included_wacoins}
                    onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, included_wacoins: e.target.value } : p))}
                  />
                </div>
                <div className="form-group">
                  <label>Vigencia (días)</label>
                  <input
                    type="number"
                    value={plan.duration_days}
                    onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, duration_days: e.target.value } : p))}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Máx. Números</label>
                  <input
                    type="number"
                    min="1"
                    value={plan.max_numbers}
                    onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, max_numbers: e.target.value } : p))}
                  />
                </div>
                <div className="form-group">
                  <label>Máx. Bots Activos</label>
                  <input
                    type="number"
                    min="1"
                    value={plan.max_bots}
                    onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, max_bots: e.target.value } : p))}
                  />
                </div>
              </div>

              <button
                type="button"
                className="btn-primary btn-block"
                disabled={busyId === plan.id}
                onClick={() => handleSavePlan(plan)}
              >
                {busyId === plan.id ? <><Loader2 size={15} className="spin" /> Guardando…</> : <><Save size={15} /> Guardar Plan</>}
              </button>
            </div>
          ))}
        </div>
      ) : tab === 'packages' ? (
        <div className="numbers-grid">
          {packages.map((pack) => (
            <div key={pack.id} className="glass-card">
              <div className="card-header">
                <h3>{pack.name}</h3>
                <span className="status-badge info font-mono">{Number(pack.wacoins) + Number(pack.bonus_wacoins || 0)} WC</span>
              </div>

              <div className="form-group">
                <label>Nombre del paquete</label>
                <input
                  type="text"
                  value={pack.name}
                  onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, name: e.target.value } : pk))}
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>WaCoins base</label>
                  <input
                    type="number"
                    value={pack.wacoins}
                    onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, wacoins: e.target.value } : pk))}
                  />
                </div>
                <div className="form-group">
                  <label>Bono extra</label>
                  <input
                    type="number"
                    value={pack.bonus_wacoins}
                    onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, bonus_wacoins: e.target.value } : pk))}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Precio COP</label>
                  <input
                    type="number"
                    value={pack.price_cop}
                    onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, price_cop: e.target.value } : pk))}
                  />
                </div>
                <div className="form-group">
                  <label>Precio Square (USD cents)</label>
                  <input
                    type="number"
                    value={pack.price_usd_cents}
                    onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, price_usd_cents: e.target.value } : pk))}
                  />
                  <small>${(Number(pack.price_usd_cents || 0) / 100).toFixed(2)} USD</small>
                </div>
              </div>

              <button
                type="button"
                className="btn-primary btn-block"
                disabled={busyId === pack.id}
                onClick={() => handleSavePackage(pack)}
              >
                {busyId === pack.id ? <><Loader2 size={15} className="spin" /> Guardando…</> : <><Save size={15} /> Guardar Paquete</>}
              </button>
            </div>
          ))}
        </div>
      ) : (
        <form onSubmit={saveGlobalSettings} className="glass-card settings-form">
          <h2 className="section-title"><Settings size={18} /> Auth, Consumo de Créditos y Square</h2>

          <div className="toggle-row">
            <div className="toggle-info">
              <div className="toggle-title">Inicio de sesión con Google OAuth</div>
              <div className="toggle-description">
                Controla si aparece el botón de Google en el login (desactivado por defecto).
              </div>
            </div>
            <button
              type="button"
              className={`toggle-switch ${settings.google_auth_enabled ? 'on' : ''}`}
              onClick={() => setSettings({ ...settings, google_auth_enabled: !settings.google_auth_enabled })}
            >
              <span className="toggle-knob" />
            </button>
          </div>

          <div className="toggle-row">
            <div className="toggle-info">
              <div className="toggle-title">Exigir saldo WaCoins para responder</div>
              <div className="toggle-description">
                Si está activo, cada respuesta IA descuenta créditos y el bot se detiene al llegar a 0 WaCoins.
              </div>
            </div>
            <button
              type="button"
              className={`toggle-switch ${settings.require_wacoins_for_bot ? 'on' : ''}`}
              onClick={() => setSettings({ ...settings, require_wacoins_for_bot: !settings.require_wacoins_for_bot })}
            >
              <span className="toggle-knob" />
            </button>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>WaCoins por cada respuesta del bot</label>
              <input
                type="number"
                min="0"
                value={settings.wacoin_cost_per_message}
                onChange={(e) => setSettings({ ...settings, wacoin_cost_per_message: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Días de prueba gratuita</label>
              <input
                type="number"
                min="1"
                value={settings.free_trial_days}
                onChange={(e) => setSettings({ ...settings, free_trial_days: e.target.value })}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label><CreditCard size={14} /> Pasarela Activa</label>
              <select
                value={settings.payment_provider}
                onChange={(e) => setSettings({ ...settings, payment_provider: e.target.value })}
              >
                <option value="square">Square (Tarjeta / Checkout)</option>
                <option value="stripe">Stripe Checkout</option>
                <option value="none">Deshabilitada (Manual)</option>
              </select>
            </div>
            <div className="form-group">
              <label>Entorno de Pago</label>
              <select
                value={settings.payment_mode}
                onChange={(e) => setSettings({ ...settings, payment_mode: e.target.value })}
              >
                <option value="sandbox">Sandbox (Pruebas)</option>
                <option value="production">Producción (Real)</option>
              </select>
            </div>
          </div>

          {settings.payment_provider === 'square' && (
            <>
              <div className="toggle-row" style={{ borderColor: settings.payment_mode === 'production' ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.35)' }}>
                <div className="toggle-info">
                  <div className="toggle-title">
                    Modo Producción Square{' '}
                    <span className={`status-badge ${settings.payment_mode === 'production' ? 'connected' : 'warning'}`} style={{ marginLeft: '8px' }}>
                      {settings.payment_mode === 'production' ? 'PRODUCCIÓN ACTIVA (Cobros Reales)' : 'SANDBOX (Pruebas)'}
                    </span>
                  </div>
                  <div className="toggle-description">
                    Activa este switch cuando hayas terminado las pruebas en Sandbox para cobrar con tus credenciales de Producción (MVL Marketing LLC).
                  </div>
                </div>
                <button
                  type="button"
                  className={`toggle-switch ${settings.payment_mode === 'production' ? 'on' : ''}`}
                  onClick={() =>
                    setSettings({
                      ...settings,
                      payment_mode: settings.payment_mode === 'production' ? 'sandbox' : 'production',
                    })
                  }
                >
                  <span className="toggle-knob" />
                </button>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Square Sandbox Application ID</label>
                  <input
                    type="text"
                    value={settings.square_application_id || ''}
                    onChange={(e) => setSettings({ ...settings, square_application_id: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Square Sandbox Location ID</label>
                  <input
                    type="text"
                    value={settings.square_location_id || ''}
                    onChange={(e) => setSettings({ ...settings, square_location_id: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Square Producción Application ID</label>
                  <input
                    type="text"
                    value={settings.square_production_application_id || ''}
                    onChange={(e) => setSettings({ ...settings, square_production_application_id: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Square Producción Location ID</label>
                  <input
                    type="text"
                    value={settings.square_production_location_id || ''}
                    onChange={(e) => setSettings({ ...settings, square_production_location_id: e.target.value })}
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <button type="submit" className="btn-primary" disabled={savingSettings}>
              {savingSettings ? <><Loader2 size={16} className="spin" /> Guardando…</> : <><Save size={16} /> Guardar Configuración</>}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
