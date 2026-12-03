import { useState } from 'react'
import Modal from '../../components/Modal'
import { getPlanInfo, getTrialOrPlanStatus } from '../../lib/plans'
import {
  Users, Plus, Search, Ban, CheckCircle2, Clock, Eye, CalendarClock,
  Smartphone, Bot, Coins, CreditCard
} from 'lucide-react'

function formatDate(d) {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
}

export default function MasterUsersTab({
  currentUserId,
  users,
  plans,
  subscriptions,
  transactions,
  busyId,
  onAddDays,
  onAddCoins,
  onChangePlan,
  onToggleSuspend,
  onSetExactExpiry,
  onOpenManualSub,
}) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [customDays, setCustomDays] = useState({})
  const [customCoins, setCustomCoins] = useState({})
  const [selectedUser, setSelectedUser] = useState(null)
  const [exactExpiry, setExactExpiry] = useState('')

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase()
    const matchesSearch =
      !q ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.first_name || '').toLowerCase().includes(q) ||
      (u.last_name || '').toLowerCase().includes(q) ||
      (u.id || '').toLowerCase().includes(q)

    if (!matchesSearch) return false
    const trial = getTrialOrPlanStatus(u)
    if (statusFilter === 'suspended') return Boolean(u.is_suspended)
    if (statusFilter === 'expired') return !u.is_suspended && trial.isExpired
    if (statusFilter === 'active') return !u.is_suspended && !trial.isExpired
    return true
  })

  function openUserDetail(u) {
    setSelectedUser(u)
    const raw = u.plan_expires_at || u.trial_ends_at
    if (raw) {
      setExactExpiry(new Date(raw).toISOString().slice(0, 16))
    } else {
      const next = new Date()
      next.setDate(next.getDate() + 7)
      setExactExpiry(next.toISOString().slice(0, 16))
    }
  }

  const userSubs = selectedUser
    ? subscriptions.filter((s) => s.user_id === selectedUser.id)
    : []
  const userTxs = selectedUser
    ? transactions.filter((t) => t.user_id === selectedUser.id).slice(0, 12)
    : []

  return (
    <>
      <div className="glass-card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <h2><Users size={18} /> Usuarios Registrados, Tiempo de Uso y WaCoins</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ minWidth: '140px' }}
            >
              <option value="all">Todos ({users.length})</option>
              <option value="active">Activos</option>
              <option value="expired">Expirados</option>
              <option value="suspended">Suspendidos</option>
            </select>
            <input
              type="text"
              placeholder="Buscar por email, nombre o ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ minWidth: '240px' }}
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
                <th>Agregar Tiempo</th>
                <th>Agregar WaCoins</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const trial = getTrialOrPlanStatus(u)
                const isSelf = u.id === currentUserId
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="font-semibold">{u.first_name} {u.last_name}</div>
                      <div className="text-xs font-mono" style={{ color: 'var(--text-2)' }}>{u.email || u.id}</div>
                      <div className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>
                        {u.numbersCount} líns · {u.activeBotsCount} bots · Reg: {new Date(u.created_at).toLocaleDateString('es-CO')}
                      </div>
                    </td>
                    <td>
                      <select
                        value={u.plan || 'free'}
                        disabled={busyId === u.id || isSelf}
                        onChange={(e) => onChangePlan(u.id, e.target.value)}
                        style={{ minWidth: '145px' }}
                      >
                        {plans.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      {isSelf ? (
                        <span className="status-badge connected">Ilimitado</span>
                      ) : u.is_suspended ? (
                        <span className="status-badge error">Suspendido</span>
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
                        <button type="button" className="btn-secondary btn-xs" disabled={busyId === u.id} onClick={() => onAddDays(u.id, 7)}>+7d</button>
                        <button type="button" className="btn-secondary btn-xs" disabled={busyId === u.id} onClick={() => onAddDays(u.id, 30)}>+30d</button>
                        <input
                          type="number"
                          min="1"
                          placeholder="Días"
                          value={customDays[u.id] || ''}
                          onChange={(e) => setCustomDays({ ...customDays, [u.id]: e.target.value })}
                          style={{ width: '58px', minHeight: '28px', padding: '4px 6px' }}
                        />
                        <button
                          type="button"
                          className="btn-primary btn-xs"
                          disabled={busyId === u.id || !customDays[u.id]}
                          onClick={() => onAddDays(u.id, customDays[u.id])}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="form-inline-row" style={{ flexWrap: 'nowrap' }}>
                        <button type="button" className="btn-secondary btn-xs" disabled={busyId === u.id} onClick={() => onAddCoins(u.id, 500)}>+500</button>
                        <input
                          type="number"
                          placeholder="WC"
                          value={customCoins[u.id] || ''}
                          onChange={(e) => setCustomCoins({ ...customCoins, [u.id]: e.target.value })}
                          style={{ width: '64px', minHeight: '28px', padding: '4px 6px' }}
                        />
                        <button
                          type="button"
                          className="btn-primary btn-xs"
                          disabled={busyId === u.id || !customCoins[u.id]}
                          onClick={() => onAddCoins(u.id, customCoins[u.id])}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn-outline btn-xs"
                          onClick={() => openUserDetail(u)}
                          title="Ver detalle operativo"
                        >
                          <Eye size={13} /> Detalle
                        </button>
                        {isSelf ? (
                          <span className="status-badge info">Master</span>
                        ) : (
                          <button
                            type="button"
                            className={`btn-xs ${u.is_suspended ? 'btn-primary' : 'btn-danger-outline'}`}
                            disabled={busyId === u.id}
                            onClick={() => onToggleSuspend(u)}
                          >
                            {u.is_suspended ? <><CheckCircle2 size={13} /> Activar</> : <><Ban size={13} /> Suspender</>}
                          </button>
                        )}
                      </div>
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

      <Modal
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? `Detalle Operativo · ${selectedUser.first_name} ${selectedUser.last_name}` : ''}
        size="lg"
      >
        {selectedUser && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-row">
              <div className="glass-card" style={{ padding: '14px' }}>
                <div className="text-xs" style={{ color: 'var(--text-3)' }}>Cuenta & Plan</div>
                <div className="font-mono text-xs mt-1">{selectedUser.email}</div>
                <div className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>ID: {selectedUser.id}</div>
                <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                  <span className="status-badge info">{getPlanInfo(selectedUser.plan).name}</span>
                  <span className="status-badge connected font-mono"><Coins size={12} /> {selectedUser.wacoin_balance ?? 0} WC</span>
                  <span className="status-badge"><Smartphone size={12} /> {selectedUser.numbersCount} líneas</span>
                  <span className="status-badge"><Bot size={12} /> {selectedUser.activeBotsCount} bots</span>
                </div>
              </div>

              <div className="glass-card" style={{ padding: '14px' }}>
                <div className="text-xs" style={{ color: 'var(--text-3)', marginBottom: '6px' }}>
                  <CalendarClock size={13} className="inline mr-1" /> Ajustar Fecha Exacta de Expiración
                </div>
                <div className="form-inline-row">
                  <input
                    type="datetime-local"
                    value={exactExpiry}
                    onChange={(e) => setExactExpiry(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={busyId === selectedUser.id || !exactExpiry}
                    onClick={() => onSetExactExpiry(selectedUser.id, new Date(exactExpiry).toISOString())}
                  >
                    Aplicar
                  </button>
                </div>
                <div style={{ marginTop: '10px' }}>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      const target = selectedUser
                      setSelectedUser(null)
                      onOpenManualSub(target)
                    }}
                  >
                    <CreditCard size={13} /> Otorgar Suscripción Manual
                  </button>
                </div>
              </div>
            </div>

            <div>
              <h4 className="section-title" style={{ fontSize: '0.92rem' }}>Suscripciones del Usuario ({userSubs.length})</h4>
              {userSubs.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-3)' }}>Sin suscripciones registradas.</p>
              ) : (
                <div className="table-responsive">
                  <table className="usage-table">
                    <thead>
                      <tr>
                        <th>Plan</th>
                        <th>Proveedor</th>
                        <th>Monto</th>
                        <th>Estado</th>
                        <th>Vence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userSubs.map((s) => (
                        <tr key={s.id}>
                          <td className="font-semibold">{getPlanInfo(s.plan).name}</td>
                          <td className="font-mono text-xs">{s.provider} ({s.environment || 'sandbox'})</td>
                          <td className="font-mono">${Number(s.amount_cop || 0).toLocaleString('es-CO')} COP</td>
                          <td><span className={`status-badge ${s.status === 'active' ? 'connected' : 'warning'}`}>{s.status}</span></td>
                          <td className="text-xs font-mono">{formatDate(s.current_period_end)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h4 className="section-title" style={{ fontSize: '0.92rem' }}>Últimos Movimientos WaCoin ({userTxs.length})</h4>
              {userTxs.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-3)' }}>Sin movimientos registrados.</p>
              ) : (
                <div className="table-responsive">
                  <table className="usage-table">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Tipo</th>
                        <th>Descripción</th>
                        <th className="text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userTxs.map((tx) => (
                        <tr key={tx.id}>
                          <td className="text-xs font-mono">{formatDate(tx.created_at)}</td>
                          <td className="font-mono text-xs">{tx.type}</td>
                          <td className="text-xs">{tx.description}</td>
                          <td className={`text-right font-mono font-semibold ${tx.amount >= 0 ? 'text-primary' : 'warn-text'}`}>
                            {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} WC
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
