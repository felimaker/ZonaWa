import { useState } from 'react'
import Modal from '../../components/Modal'
import { getPlanInfo } from '../../lib/plans'
import { CreditCard, Receipt, Webhook, Plus, Search } from 'lucide-react'

function formatDate(d) {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
}

export default function MasterBillingTab({
  mode, // 'subscriptions' | 'payments'
  users,
  plans,
  subscriptions,
  transactions,
  webhookEvents,
  busyId,
  manualSubModal,
  setManualSubModal,
  onGrantManualSub,
  onUpdateSubStatus,
}) {
  const [subFilter, setSubFilter] = useState('all')
  const [txTypeFilter, setTxTypeFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [manualForm, setManualForm] = useState({
    userId: '',
    plan: 'starter',
    durationDays: 30,
    amountCop: 49000,
    grantCoins: true,
    notes: 'Activación manual Master',
  })

  const usersById = {}
  for (const u of users) usersById[u.id] = u

  const filteredSubs = subscriptions.filter((s) => {
    const u = usersById[s.user_id]
    const q = search.toLowerCase()
    const matchesSearch =
      !q ||
      (u?.email || '').toLowerCase().includes(q) ||
      (u?.first_name || '').toLowerCase().includes(q) ||
      (s.external_payment_id || '').toLowerCase().includes(q) ||
      (s.external_subscription_id || '').toLowerCase().includes(q)
    const matchesStatus = subFilter === 'all' || s.status === subFilter
    return matchesSearch && matchesStatus
  })

  const filteredTxs = transactions.filter((t) => {
    const u = usersById[t.user_id]
    const q = search.toLowerCase()
    const matchesSearch =
      !q ||
      (u?.email || '').toLowerCase().includes(q) ||
      (t.description || '').toLowerCase().includes(q)
    const matchesType = txTypeFilter === 'all' || t.type === txTypeFilter
    return matchesSearch && matchesType
  })

  function openManualModal(prefillUser = null) {
    setManualForm({
      userId: prefillUser?.id || users[0]?.id || '',
      plan: 'starter',
      durationDays: 30,
      amountCop: 49000,
      grantCoins: true,
      notes: 'Activación manual Master',
    })
    setManualSubModal(true)
  }

  async function submitManualSub(e) {
    e.preventDefault()
    await onGrantManualSub(manualForm)
  }

  if (mode === 'subscriptions') {
    return (
      <>
        <div className="glass-card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
            <h2><CreditCard size={18} /> Control de Suscripciones ({subscriptions.length})</h2>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select value={subFilter} onChange={(e) => setSubFilter(e.target.value)}>
                <option value="all">Todos los estados</option>
                <option value="active">Activas</option>
                <option value="past_due">En mora (past_due)</option>
                <option value="pending">Pendientes</option>
                <option value="canceled">Canceladas</option>
              </select>
              <input
                type="text"
                placeholder="Buscar usuario o ID pago…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ minWidth: '210px' }}
              />
              <button type="button" className="btn-primary btn-sm" onClick={() => openManualModal()}>
                <Plus size={14} /> Nueva Suscripción Manual
              </button>
            </div>
          </div>

          <div className="table-responsive">
            <table className="usage-table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Plan</th>
                  <th>Pasarela</th>
                  <th>Monto</th>
                  <th>Estado</th>
                  <th>Fin de Periodo</th>
                  <th>Cambiar Estado</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubs.map((s) => {
                  const u = usersById[s.user_id]
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="font-semibold">{u ? `${u.first_name} ${u.last_name}` : 'Usuario'}</div>
                        <div className="text-xs font-mono" style={{ color: 'var(--text-2)' }}>{u?.email || s.user_id}</div>
                      </td>
                      <td className="font-semibold">{getPlanInfo(s.plan).name}</td>
                      <td>
                        <div className="font-mono text-xs">{s.provider} · {s.environment || 'sandbox'}</div>
                        {s.external_payment_id && (
                          <div className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>
                            Pay: {s.external_payment_id.slice(0, 14)}…
                          </div>
                        )}
                      </td>
                      <td className="font-mono font-semibold">${Number(s.amount_cop || 0).toLocaleString('es-CO')} COP</td>
                      <td>
                        <span className={`status-badge ${s.status === 'active' ? 'connected' : s.status === 'canceled' ? 'error' : 'warning'}`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="text-xs font-mono">{formatDate(s.current_period_end)}</td>
                      <td>
                        <select
                          value={s.status}
                          disabled={busyId === s.id}
                          onChange={(e) => onUpdateSubStatus(s.id, e.target.value)}
                          style={{ minWidth: '130px' }}
                        >
                          <option value="active">active</option>
                          <option value="past_due">past_due</option>
                          <option value="pending">pending</option>
                          <option value="canceled">canceled</option>
                        </select>
                      </td>
                    </tr>
                  )
                })}
                {filteredSubs.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-3)' }}>
                      <Search size={16} className="inline mr-2" /> Sin suscripciones registradas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <Modal
          open={manualSubModal}
          onClose={() => setManualSubModal(false)}
          title="Activar Suscripción Manual"
          size="md"
        >
          <form onSubmit={submitManualSub} className="settings-form">
            <div className="form-group">
              <label>Usuario</label>
              <select
                value={manualForm.userId}
                onChange={(e) => setManualForm({ ...manualForm, userId: e.target.value })}
                required
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.first_name} {u.last_name} ({u.email || u.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Plan</label>
                <select
                  value={manualForm.plan}
                  onChange={(e) => {
                    const p = plans.find((x) => x.id === e.target.value)
                    setManualForm({
                      ...manualForm,
                      plan: e.target.value,
                      durationDays: p?.duration_days || 30,
                      amountCop: p?.price_cop || 0,
                    })
                  }}
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Duración (días)</label>
                <input
                  type="number"
                  min="1"
                  value={manualForm.durationDays}
                  onChange={(e) => setManualForm({ ...manualForm, durationDays: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Monto registrado (COP)</label>
                <input
                  type="number"
                  min="0"
                  value={manualForm.amountCop}
                  onChange={(e) => setManualForm({ ...manualForm, amountCop: Number(e.target.value) })}
                />
              </div>
              <div className="form-group">
                <label>Nota / Referencia de pago</label>
                <input
                  type="text"
                  value={manualForm.notes}
                  onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="toggle-row">
              <div className="toggle-info">
                <div className="toggle-title">Acreditar WaCoins incluidos del plan</div>
                <div className="toggle-description">Suma automáticamente los créditos mensuales configurados en el plan.</div>
              </div>
              <button
                type="button"
                className={`toggle-switch ${manualForm.grantCoins ? 'on' : ''}`}
                onClick={() => setManualForm({ ...manualForm, grantCoins: !manualForm.grantCoins })}
              >
                <span className="toggle-knob" />
              </button>
            </div>

            <button type="submit" className="btn-primary btn-block" disabled={busyId === 'manual-sub'}>
              Activar Suscripción
            </button>
          </form>
        </Modal>
      </>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="glass-card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <h2><Receipt size={18} /> Flujo de Pagos y Ledger WaCoin ({filteredTxs.length})</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select value={txTypeFilter} onChange={(e) => setTxTypeFilter(e.target.value)}>
              <option value="all">Todos los tipos</option>
              <option value="purchase">Compras (purchase)</option>
              <option value="subscription">Suscripciones</option>
              <option value="admin_adjustment">Ajustes Master</option>
              <option value="usage">Consumo IA (usage)</option>
              <option value="signup_bonus">Bono registro</option>
              <option value="referral_bonus">Referidos</option>
            </select>
            <input
              type="text"
              placeholder="Buscar por email o descripción…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ minWidth: '220px' }}
            />
          </div>
        </div>

        <div className="table-responsive">
          <table className="usage-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Usuario</th>
                <th>Tipo</th>
                <th>Descripción</th>
                <th className="text-right">WaCoins</th>
              </tr>
            </thead>
            <tbody>
              {filteredTxs.slice(0, 100).map((tx) => {
                const u = usersById[tx.user_id]
                return (
                  <tr key={tx.id}>
                    <td className="text-xs font-mono">{formatDate(tx.created_at)}</td>
                    <td>
                      <div className="text-xs font-semibold">{u ? `${u.first_name} ${u.last_name}` : 'Usuario'}</div>
                      <div className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>{u?.email || tx.user_id}</div>
                    </td>
                    <td><span className="status-badge info font-mono">{tx.type}</span></td>
                    <td className="text-xs">{tx.description}</td>
                    <td className={`text-right font-mono font-semibold ${tx.amount >= 0 ? 'text-primary' : 'warn-text'}`}>
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} WC
                    </td>
                  </tr>
                )
              })}
              {filteredTxs.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-3)' }}>Sin transacciones registradas.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="glass-card">
        <div className="card-header">
          <h2><Webhook size={18} /> Auditoría de Webhooks Square ({webhookEvents.length})</h2>
        </div>
        <div className="table-responsive">
          <table className="usage-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Evento</th>
                <th>Entorno</th>
                <th>Entidad</th>
                <th>Estado</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {webhookEvents.slice(0, 50).map((ev) => (
                <tr key={ev.event_id}>
                  <td className="text-xs font-mono">{formatDate(ev.created_at)}</td>
                  <td className="font-mono text-xs">{ev.event_type}</td>
                  <td className="font-mono text-xs">{ev.environment}</td>
                  <td className="font-mono text-xs">{ev.entity_id || '—'}</td>
                  <td>
                    <span className={`status-badge ${ev.status === 'processed' ? 'connected' : ev.status === 'failed' ? 'error' : 'warning'}`}>
                      {ev.status}
                    </span>
                  </td>
                  <td className="text-xs">{ev.error_summary || 'OK'}</td>
                </tr>
              ))}
              {webhookEvents.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-3)' }}>Sin eventos webhook registrados aún.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
