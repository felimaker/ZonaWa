import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '../../contexts/useAuthContext'
import { useToast } from '../../components/useToastContext'
import { supabase } from '../../lib/supabase'
import Modal from '../../components/Modal'
import { LifeBuoy, Plus, MessageSquare, Send, Loader2 } from 'lucide-react'

const STATUS_LABELS = {
  open: 'Abierto',
  in_progress: 'En progreso',
  waiting_user: 'Respuesta de Soporte',
  resolved: 'Resuelto',
  closed: 'Cerrado',
}

function formatDate(d) {
  if (!d) return '—'
  return new Date(d).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
}

export default function SupportTickets() {
  const { user } = useAuth()
  const { toast } = useToast()

  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [newModal, setNewModal] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState({
    subject: '',
    category: 'general',
    priority: 'normal',
    message: '',
  })

  const [activeTicket, setActiveTicket] = useState(null)
  const [messages, setMessages] = useState([])
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)

  const loadTickets = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('support_tickets')
        .select('*')
        .eq('user_id', user.id)
        .order('last_message_at', { ascending: false })
      if (error) throw error
      setTickets(data || [])
    } catch (err) {
      console.error('Error loading tickets:', err)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    const timer = setTimeout(() => { loadTickets() }, 0)
    return () => clearTimeout(timer)
  }, [loadTickets])

  async function handleCreateTicket(e) {
    e.preventDefault()
    if (!form.subject.trim() || !form.message.trim()) return
    setSubmitting(true)
    try {
      const { data: created, error } = await supabase
        .from('support_tickets')
        .insert({
          user_id: user.id,
          subject: form.subject.trim(),
          category: form.category,
          priority: form.priority,
        })
        .select()
        .single()
      if (error) throw error

      const { error: msgErr } = await supabase
        .from('support_ticket_messages')
        .insert({
          ticket_id: created.id,
          sender_id: user.id,
          sender_role: 'user',
          message: form.message.trim(),
          is_internal_note: false,
        })
      if (msgErr) throw msgErr

      toast({ message: `Ticket #${created.ticket_number} enviado al equipo Master`, type: 'success' })
      setNewModal(false)
      setForm({ subject: '', category: 'general', priority: 'normal', message: '' })
      await loadTickets()
    } catch (err) {
      toast({ message: err.message || 'No se pudo crear el ticket', type: 'error' })
    } finally {
      setSubmitting(false)
    }
  }

  async function openThread(ticket) {
    setActiveTicket(ticket)
    setLoadingMsgs(true)
    setReplyText('')
    try {
      const { data, error } = await supabase
        .from('support_ticket_messages')
        .select('*')
        .eq('ticket_id', ticket.id)
        .eq('is_internal_note', false)
        .order('created_at', { ascending: true })
      if (error) throw error
      setMessages(data || [])
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setLoadingMsgs(false)
    }
  }

  async function handleSendReply(e) {
    e.preventDefault()
    if (!replyText.trim() || !activeTicket) return
    setSendingReply(true)
    try {
      const { error } = await supabase.from('support_ticket_messages').insert({
        ticket_id: activeTicket.id,
        sender_id: user.id,
        sender_role: 'user',
        message: replyText.trim(),
        is_internal_note: false,
      })
      if (error) throw error
      setReplyText('')
      await openThread(activeTicket)
      await loadTickets()
      toast({ message: 'Mensaje enviado', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setSendingReply(false)
    }
  }

  return (
    <div className="glass-card" style={{ marginBottom: '20px' }}>
      <div className="card-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2><LifeBuoy size={18} /> Soporte Técnico Directo (Tickets)</h2>
          <p className="card-description">¿Necesitas más tiempo de prueba, recarga manual o ayuda técnica? Abre un ticket.</p>
        </div>
        <button type="button" className="btn-primary btn-sm" onClick={() => setNewModal(true)}>
          <Plus size={14} /> Nuevo Ticket
        </button>
      </div>

      {loading ? (
        <div className="text-xs" style={{ color: 'var(--text-3)' }}><Loader2 size={14} className="spin inline mr-1" /> Cargando tus tickets…</div>
      ) : tickets.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--text-3)' }}>
          No tienes tickets de soporte abiertos todavía.
        </p>
      ) : (
        <div className="table-responsive">
          <table className="usage-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Asunto</th>
                <th>Categoría</th>
                <th>Estado</th>
                <th>Última actualización</th>
                <th>Ver</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="font-mono font-semibold">#{t.ticket_number}</td>
                  <td className="font-semibold">{t.subject}</td>
                  <td className="font-mono text-xs">{t.category}</td>
                  <td>
                    <span className={`status-badge ${t.status === 'resolved' || t.status === 'closed' ? 'connected' : t.status === 'waiting_user' ? 'warning' : 'info'}`}>
                      {STATUS_LABELS[t.status] || t.status}
                    </span>
                  </td>
                  <td className="text-xs font-mono">{formatDate(t.last_message_at)}</td>
                  <td>
                    <button type="button" className="btn-secondary btn-xs" onClick={() => openThread(t)}>
                      <MessageSquare size={12} /> Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={newModal} onClose={() => setNewModal(false)} title="Crear Ticket de Soporte" size="md">
        <form onSubmit={handleCreateTicket} className="settings-form">
          <div className="form-group">
            <label>Asunto</label>
            <input
              type="text"
              placeholder="Ej: Extender días de prueba / Problema con QR / Recarga WaCoins"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              required
            />
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Categoría</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option value="general">General</option>
                <option value="billing">Suscripción y Pagos</option>
                <option value="wacoins">WaCoins y Tiempo de Uso</option>
                <option value="whatsapp">Conexión WhatsApp</option>
                <option value="ai_agents">Agentes IA</option>
                <option value="technical">Soporte Técnico</option>
              </select>
            </div>
            <div className="form-group">
              <label>Prioridad</label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="low">Baja</option>
                <option value="normal">Normal</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Detalle de tu solicitud</label>
            <textarea
              rows={4}
              placeholder="Describe cómo podemos ayudarte…"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              required
            />
          </div>

          <button type="submit" className="btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Enviando…' : 'Enviar Ticket'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={activeTicket ? `Ticket #${activeTicket.ticket_number} · ${activeTicket.subject}` : ''}
        size="md"
      >
        {activeTicket && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {loadingMsgs ? (
                <p className="text-xs" style={{ color: 'var(--text-3)' }}>Cargando mensajes…</p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: m.sender_role === 'master' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(255, 255, 255, 0.03)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span className="text-xs font-semibold">
                        {m.sender_role === 'master' ? 'Soporte Master' : 'Tú'}
                      </span>
                      <span className="text-xs font-mono" style={{ color: 'var(--text-3)' }}>{formatDate(m.created_at)}</span>
                    </div>
                    <div className="text-sm" style={{ whiteSpace: 'pre-wrap' }}>{m.message}</div>
                  </div>
                ))
              )}
            </div>

            {activeTicket.status !== 'closed' && (
              <form onSubmit={handleSendReply} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <textarea
                  rows={3}
                  placeholder="Escribe una respuesta…"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  required
                />
                <button type="submit" className="btn-primary btn-sm" disabled={sendingReply || !replyText.trim()}>
                  <Send size={14} /> {sendingReply ? 'Enviando…' : 'Enviar Mensaje'}
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
