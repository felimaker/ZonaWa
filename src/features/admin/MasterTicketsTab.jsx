import { useState, useCallback } from 'react'
import Modal from '../../components/Modal'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../components/useToastContext'
import { getPlanInfo, getTrialOrPlanStatus } from '../../lib/plans'
import { LifeBuoy, MessageSquare, Send, Clock, Coins, Lock, CheckCircle2 } from 'lucide-react'

const STATUS_LABELS = {
  open: 'Abierto',
  in_progress: 'En progreso',
  waiting_user: 'Esperando usuario',
  resolved: 'Resuelto',
  closed: 'Cerrado',
}

const PRIORITY_COLORS = {
  urgent: 'error',
  high: 'warning',
  normal: 'info',
  low: 'connected',
}

function formatDate(d) {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
}

export default function MasterTicketsTab({
  masterUserId,
  tickets,
  users,
  plans,
  busyId,
  onReload,
  onAddDays,
  onAddCoins,
  onChangePlan,
}) {
  const { toast } = useToast()
  const [statusFilter, setStatusFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [activeTicket, setActiveTicket] = useState(null)
  const [messages, setMessages] = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [isInternal, setIsInternal] = useState(false)
  const [sending, setSending] = useState(false)

  const usersById = {}
  for (const u of users) usersById[u.id] = u

  const filteredTickets = tickets.filter((t) => {
    const okStatus = statusFilter === 'all' || t.status === statusFilter
    const okPriority = priorityFilter === 'all' || t.priority === priorityFilter
    return okStatus && okPriority
  })

  const openTicketModal = useCallback(async (ticket) => {
    setActiveTicket(ticket)
    setLoadingMsgs(true)
    setReplyText('')
    setIsInternal(false)
    try {
      const { data, error } = await supabase
        .from('support_ticket_messages')
        .select('*')
        .eq('ticket_id', ticket.id)
        .order('created_at', { ascending: true })
      if (error) throw error
      setMessages(data || [])
    } catch (err) {
      toast({ message: 'Error cargando mensajes: ' + err.message, type: 'error' })
    } finally {
      setLoadingMsgs(false)
    }
  }, [toast])

  async function handleUpdateTicketField(ticketId, updates) {
    try {
      const payload = { ...updates, updated_at: new Date().toISOString() }
      if (updates.status === 'resolved') payload.resolved_at = new Date().toISOString()
      const { error } = await supabase.from('support_tickets').update(payload).eq('id', ticketId)
      if (error) throw error
      if (activeTicket?.id === ticketId) {
        setActiveTicket((prev) => ({ ...prev, ...payload }))
      }
      toast({ message: 'Ticket actualizado', type: 'success' })
      await onReload()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    }
  }

  async function handleSendReply(e) {
    e.preventDefault()
    if (!replyText.trim() || !activeTicket) return
    setSending(true)
    try {
      const { error } = await supabase.from('support_ticket_messages').insert({
        ticket_id: activeTicket.id,
        sender_id: masterUserId,
        sender_role: 'master',
        message: replyText.trim(),
        is_internal_note: isInternal,
      })
      if (error) throw error
      setReplyText('')
      await openTicketModal(activeTicket)
      await onReload()
      toast({ message: isInternal ? 'Nota interna guardada' : 'Respuesta enviada al usuario', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setSending(false)
    }
  }

  const ticketUser = activeTicket ? usersById[activeTicket.user_id] : null
  const ticketUserTrial = ticketUser ? getTrialOrPlanStatus(ticketUser) : null

  return (
    <>
      <div className="glass-card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
          <h2><LifeBuoy size={18} /> Mesa de Soporte & Tickets ({tickets.length})</h2>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">Todos los estados</option>
              <option value="open">Abiertos</option>
              <option value="in_progress">En progreso</option>
              <option value="waiting_user">Esperando usuario</option>
              <option value="resolved">Resueltos</option>
              <option value="closed">Cerrados</option>
            </select>
            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="all">Todas las prioridades</option>
              <option value="urgent">Urgente</option>
              <option value="high">Alta</option>
              <option value="normal">Normal</option>
              <option value="low">Baja</option>
            </select>
          </div>
        </div>

        <div className="table-responsive">
          <table className="usage-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Asunto & Categoría</th>
                <th>Usuario</th>
                <th>Prioridad</th>
                <th>Estado</th>
                <th>Última Actividad</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {filteredTickets.map((t) => {
                const u = usersById[t.user_id]
                return (
                  <tr key={t.id}>
                    <td className="font-mono font-semibold">#{t.ticket_number}</td>
                    <td>
                      <div className="font-semibold">{t.subject}</div>
                      <div className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>{t.category}</div>
                    </td>
                    <td>
                      <div className="text-xs font-semibold">{u ? `${u.first_name} ${u.last_name}` : 'Usuario'}</div>
                      <div className="text-xs font-mono" style={{ color: 'var(--text-2)' }}>{u?.email || t.user_id}</div>
                    </td>
                    <td>
                      <span className={`status-badge ${PRIORITY_COLORS[t.priority] || 'info'}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td>
                      <span className={`status-badge ${t.status === 'resolved' || t.status === 'closed' ? 'connected' : t.status === 'open' ? 'warning' : 'info'}`}>
                        {STATUS_LABELS[t.status] || t.status}
                      </span>
                    </td>
                    <td className="text-xs font-mono">{formatDate(t.last_message_at)}</td>
                    <td>
                      <button type="button" className="btn-primary btn-xs" onClick={() => openTicketModal(t)}>
                        <MessageSquare size={13} /> Atender
                      </button>
                    </td>
                  </tr>
                )
              })}
              {filteredTickets.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-3)' }}>
                    No hay tickets en esta vista.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket ? `Ticket #${activeTicket.ticket_number} · ${activeTicket.subject}` : ''}
        size="lg"
      >
        {activeTicket && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Controles del ticket + Acciones rápidas de soporte sobre el usuario */}
            <div className="glass-card" style={{ padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                <div>
                  <div className="font-semibold text-sm">
                    {ticketUser ? `${ticketUser.first_name} ${ticketUser.last_name}` : 'Usuario'} ·{' '}
                    <span className="font-mono text-xs" style={{ color: 'var(--text-2)' }}>{ticketUser?.email}</span>
                  </div>
                  {ticketUser && (
                    <div className="text-xs font-mono mt-1" style={{ color: 'var(--text-3)' }}>
                      Plan: {getPlanInfo(ticketUser.plan).name} · Vigencia: {ticketUserTrial?.isExpired ? 'Expirado' : `${ticketUserTrial?.daysRemaining}d`} · Saldo: {ticketUser.wacoin_balance ?? 0} WC
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    value={activeTicket.status}
                    onChange={(e) => handleUpdateTicketField(activeTicket.id, { status: e.target.value })}
                  >
                    {Object.entries(STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                  <select
                    value={activeTicket.priority}
                    onChange={(e) => handleUpdateTicketField(activeTicket.id, { priority: e.target.value })}
                  >
                    <option value="low">Prioridad: Baja</option>
                    <option value="normal">Prioridad: Normal</option>
                    <option value="high">Prioridad: Alta</option>
                    <option value="urgent">Prioridad: Urgente</option>
                  </select>
                </div>
              </div>

              {ticketUser && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
                  <span className="text-xs" style={{ color: 'var(--text-3)', alignSelf: 'center' }}>Acciones rápidas soporte:</span>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={busyId === ticketUser.id}
                    onClick={() => onAddDays(ticketUser.id, 7)}
                  >
                    <Clock size={12} /> +7 días
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={busyId === ticketUser.id}
                    onClick={() => onAddDays(ticketUser.id, 30)}
                  >
                    <Clock size={12} /> +30 días
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-xs"
                    disabled={busyId === ticketUser.id}
                    onClick={() => onAddCoins(ticketUser.id, 500)}
                  >
                    <Coins size={12} /> +500 WaCoins
                  </button>
                  <select
                    value={ticketUser.plan || 'free'}
                    disabled={busyId === ticketUser.id}
                    onChange={(e) => onChangePlan(ticketUser.id, e.target.value)}
                    style={{ minHeight: '28px', padding: '2px 8px' }}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>Plan: {p.name}</option>
                    ))}
                  </select>
                  {activeTicket.status !== 'resolved' && (
                    <button
                      type="button"
                      className="btn-primary btn-xs"
                      onClick={() => handleUpdateTicketField(activeTicket.id, { status: 'resolved' })}
                    >
                      <CheckCircle2 size={12} /> Marcar Resuelto
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Hilo de mensajes */}
            <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', padding: '4px' }}>
              {loadingMsgs ? (
                <p className="text-xs" style={{ color: 'var(--text-3)' }}>Cargando conversación…</p>
              ) : messages.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-3)' }}>Sin mensajes todavía.</p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: m.is_internal_note
                        ? 'rgba(245, 158, 11, 0.12)'
                        : m.sender_role === 'master'
                        ? 'rgba(34, 197, 94, 0.1)'
                        : 'rgba(255, 255, 255, 0.03)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span className="text-xs font-semibold">
                        {m.is_internal_note ? (
                          <><Lock size={11} className="inline mr-1" /> Nota Interna Master</>
                        ) : m.sender_role === 'master' ? (
                          'Soporte Master'
                        ) : (
                          ticketUser?.first_name || 'Usuario'
                        )}
                      </span>
                      <span className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>{formatDate(m.created_at)}</span>
                    </div>
                    <div className="text-sm" style={{ whiteSpace: 'pre-wrap' }}>{m.message}</div>
                  </div>
                ))
              )}
            </div>

            {/* Formulario de respuesta */}
            <form onSubmit={handleSendReply} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <textarea
                rows={3}
                placeholder={isInternal ? 'Escribe una nota interna (solo visible para Master)…' : 'Escribe tu respuesta para el usuario…'}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                required
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '0.82rem' }}>
                  <input
                    type="checkbox"
                    checked={isInternal}
                    onChange={(e) => setIsInternal(e.target.checked)}
                    style={{ width: 'auto', minHeight: 'auto' }}
                  />
                  <Lock size={13} /> Guardar como nota interna (oculta al usuario)
                </label>
                <button type="submit" className="btn-primary btn-sm" disabled={sending || !replyText.trim()}>
                  <Send size={14} /> {sending ? 'Enviando…' : isInternal ? 'Guardar Nota' : 'Enviar Respuesta'}
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </>
  )
}
