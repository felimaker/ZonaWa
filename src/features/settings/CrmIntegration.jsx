import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../contexts/useAuthContext'
import { useToast } from '../../components/useToastContext'
import ConfirmModal from '../../components/ConfirmModal'
import { Key, Globe, Plus, Trash2, Copy, Check, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react'

export default function CrmIntegration() {
  const { user } = useAuth()
  const { toast } = useToast()
  
  // State
  const [apiKeys, setApiKeys] = useState([])
  const [webhooks, setWebhooks] = useState([])
  const [loadingKeys, setLoadingKeys] = useState(false)
  const [loadingWebhooks, setLoadingWebhooks] = useState(false)
  
  // API Key Form State
  const [newKeyNickname, setNewKeyNickname] = useState('')
  const [generatingKey, setGeneratingKey] = useState(false)
  const [revealedKey, setRevealedKey] = useState(null) // plain text key to display once
  const [copiedKey, setCopiedKey] = useState(false)
  
  // Webhook Form State
  const [webhookUrl, setWebhookUrl] = useState('')
  const [events, setEvents] = useState({ 'message.received': true, 'message.sent': true })
  const [creatingWebhook, setCreatingWebhook] = useState(false)
  const [confirmAction, setConfirmAction] = useState(null) // { type: 'key' | 'webhook', id }

  const fetchApiKeys = useCallback(async () => {
    setLoadingKeys(true)
    try {
      const { data, error } = await supabase
        .from('crm_api_keys')
        .select('id, nickname, key_prefix, created_at, last_used_at')
        .order('created_at', { ascending: false })
      if (error) throw error
      setApiKeys(data || [])
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setLoadingKeys(false)
    }
  }, [toast])

  const fetchWebhooks = useCallback(async () => {
    setLoadingWebhooks(true)
    try {
      const { data, error } = await supabase
        .from('crm_webhooks')
        .select('id, url, secret, events, is_active, created_at')
        .order('created_at', { ascending: false })
      if (error) throw error
      setWebhooks(data || [])
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setLoadingWebhooks(false)
    }
  }, [toast])

  useEffect(() => {
    if (!user) return
    const timer = setTimeout(() => {
      fetchApiKeys()
      fetchWebhooks()
    }, 0)
    return () => clearTimeout(timer)
  }, [user, fetchApiKeys, fetchWebhooks])

  // Generate a random secure API Key client-side
  function generateRawApiKey() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
    let token = 'zw_live_'
    const randomArray = new Uint8Array(32)
    crypto.getRandomValues(randomArray)
    for (let i = 0; i < randomArray.length; i++) {
      token += chars[randomArray[i] % chars.length]
    }
    return token
  }

  // Helper to hash key using SHA-256 in browser
  async function hashApiKey(key) {
    const msgBuffer = new TextEncoder().encode(key)
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
  }

  async function handleCreateApiKey(e) {
    e.preventDefault()
    if (!newKeyNickname.trim()) return
    setGeneratingKey(true)
    try {
      const rawKey = generateRawApiKey()
      const keyHash = await hashApiKey(rawKey)
      const prefix = rawKey.substring(0, 11) // "zw_live_xxx"
      
      const { error } = await supabase
        .from('crm_api_keys')
        .insert({
          user_id: user.id,
          nickname: newKeyNickname,
          api_key_hash: keyHash,
          key_prefix: prefix
        })
        .select()
        .single()
        
      if (error) throw error
      
      setRevealedKey(rawKey)
      setNewKeyNickname('')
      fetchApiKeys()
      toast({ message: 'API Key generada con éxito', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setGeneratingKey(false)
    }
  }

  async function handleRevokeApiKey(id) {
    try {
      const { error } = await supabase
        .from('crm_api_keys')
        .delete()
        .eq('id', id)
      if (error) throw error
      fetchApiKeys()
      toast({ message: 'API Key revocada correctamente', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setConfirmAction(null)
    }
  }

  function isSafePublicHttpsUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'https:') return false
      const host = parsed.hostname.toLowerCase()
      if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
        return false
      }
      if (
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^169\.254\./.test(host) ||
        /^0\./.test(host) ||
        /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
      ) {
        return false
      }
      return true
    } catch {
      return false
    }
  }

  function generateSecureWebhookSecret() {
    const bytes = new Uint8Array(24)
    crypto.getRandomValues(bytes)
    return 'zw_sec_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  }

  async function handleCreateWebhook(e) {
    e.preventDefault()
    const cleanUrl = webhookUrl.trim()
    if (!cleanUrl) return

    if (!isSafePublicHttpsUrl(cleanUrl)) {
      toast({ message: 'La URL del Webhook debe ser pública y comenzar con https://', type: 'warning' })
      return
    }
    
    const selectedEvents = Object.keys(events).filter(k => events[k])
    if (selectedEvents.length === 0) {
      toast({ message: 'Debes seleccionar al menos un evento para suscribirte.', type: 'warning' })
      return
    }

    setCreatingWebhook(true)
    try {
      const randomSecret = generateSecureWebhookSecret()
      
      const { error } = await supabase
        .from('crm_webhooks')
        .insert({
          user_id: user.id,
          url: cleanUrl,
          secret: randomSecret,
          events: selectedEvents,
          is_active: true
        })

      if (error) throw error
      
      setWebhookUrl('')
      fetchWebhooks()
      toast({ message: 'Webhook de CRM registrado con éxito', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setCreatingWebhook(false)
    }
  }

  async function handleRevokeWebhook(id) {
    try {
      const { error } = await supabase
        .from('crm_webhooks')
        .delete()
        .eq('id', id)
      if (error) throw error
      fetchWebhooks()
      toast({ message: 'Webhook eliminado correctamente', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setConfirmAction(null)
    }
  }

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(true)
    setTimeout(() => setCopiedKey(false), 2000)
    toast({ message: 'Copiado al portapapeles', type: 'success' })
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Integración CRM Externo</h1>
          <p className="page-subtitle">Conecta tu CRM y habilita chats de WhatsApp y eventos en tiempo real</p>
        </div>
      </div>

      <div className="crm-grid">
        {/* API KEY PANEL */}
        <div className="glass-card">
          <div className="card-header">
            <Key size={18} />
            <h2>API Keys (Tokens de Acceso)</h2>
          </div>
          
          <p className="card-description">
            Genera tokens de acceso seguro para autenticar las llamadas REST de tu CRM hacia la API de ZonaWa.
          </p>

          <form onSubmit={handleCreateApiKey} className="form-inline-row">
            <input
              type="text"
              placeholder="Nombre (ej: Hubspot CRM, CRM Interno)"
              value={newKeyNickname}
              onChange={(e) => setNewKeyNickname(e.target.value)}
              required
              className="flex-grow"
              id="new-key-nickname"
            />
            <button type="submit" className="btn-primary" disabled={generatingKey}>
              {generatingKey ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
              Generar
            </button>
          </form>

          {/* REVEAL NEW KEY SAFE BANNER */}
          {revealedKey && (
            <div className="safe-reveal-card">
              <div className="safe-reveal-header">
                <ShieldAlert size={18} className="text-warning" />
                <h3>Guarda tu API Key en un lugar seguro</h3>
              </div>
              <p>Por razones de seguridad, solo podemos mostrarte esta clave **una sola vez**. No podrás recuperarla después.</p>
              
              <div className="reveal-key-container">
                <code className="api-key-code">{revealedKey}</code>
                <button type="button" className="btn-icon" onClick={() => copyToClipboard(revealedKey)}>
                  {copiedKey ? <Check size={16} className="text-success" /> : <Copy size={16} />}
                </button>
              </div>

              <button type="button" className="btn-secondary btn-block mt-3" onClick={() => setRevealedKey(null)}>
                Entendido, la he guardado
              </button>
            </div>
          )}

          {/* KEYS LIST */}
          <div className="data-table-container mt-4">
            {loadingKeys ? (
              <div className="loading-container"><Loader2 size={24} className="spin" /></div>
            ) : apiKeys.length === 0 ? (
              <div className="empty-state-message">No tienes API Keys generadas.</div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Clave (Prefijo)</th>
                    <th>Creada</th>
                    <th>Último Uso</th>
                    <th className="text-right">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {apiKeys.map(key => (
                    <tr key={key.id}>
                      <td><strong>{key.nickname}</strong></td>
                      <td><code>{key.key_prefix}••••••••</code></td>
                      <td>{new Date(key.created_at).toLocaleDateString()}</td>
                      <td>{key.last_used_at ? new Date(key.last_used_at).toLocaleDateString() : 'Nunca'}</td>
                      <td className="text-right">
                        <button type="button" className="btn-icon btn-danger" onClick={() => setConfirmAction({ type: 'key', id: key.id })}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* WEBHOOKS PANEL */}
        <div className="glass-card">
          <div className="card-header">
            <Globe size={18} />
            <h2>Webhooks del CRM (Eventos)</h2>
          </div>
          
          <p className="card-description">
            Configura URLs de tu CRM para recibir notificaciones inmediatas de mensajes entrantes y respuestas en tiempo real.
          </p>

          <form onSubmit={handleCreateWebhook} className="webhook-form-card">
            <div className="form-group">
              <label>URL de Destino del Webhook</label>
              <input
                type="url"
                placeholder="https://crm.tuempresa.com/webhooks/zonawa"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                required
                id="webhook-url-input"
              />
            </div>

            <div className="form-group">
              <label>Eventos Suscritos</label>
              <div className="checkbox-row-container">
                <label className="checkbox-label-item">
                  <input
                    type="checkbox"
                    checked={events['message.received']}
                    onChange={(e) => setEvents({ ...events, 'message.received': e.target.checked })}
                  />
                  <span>Mensaje Recibido (Cliente)</span>
                </label>
                <label className="checkbox-label-item">
                  <input
                    type="checkbox"
                    checked={events['message.sent']}
                    onChange={(e) => setEvents({ ...events, 'message.sent': e.target.checked })}
                  />
                  <span>Mensaje Enviado (Bot/Agente)</span>
                </label>
              </div>
            </div>

            <button type="submit" className="btn-primary btn-block" disabled={creatingWebhook}>
              {creatingWebhook ? <><Loader2 size={16} className="spin mr-2" /> Registrando…</> : <><Plus size={16} className="mr-2" /> Agregar Webhook</>}
            </button>
          </form>

          {/* WEBHOOKS LIST */}
          <div className="data-table-container mt-4">
            {loadingWebhooks ? (
              <div className="loading-container"><Loader2 size={24} className="spin" /></div>
            ) : webhooks.length === 0 ? (
              <div className="empty-state-message">No tienes webhooks configurados.</div>
            ) : (
              <div className="webhook-list-elements">
                {webhooks.map(wh => (
                  <div key={wh.id} className="webhook-list-item-card">
                    <div className="webhook-item-header">
                      <div className="webhook-url-line">
                        <Globe size={14} className="text-primary" />
                        <span className="truncate-url" title={wh.url}>{wh.url}</span>
                      </div>
                      <button type="button" className="btn-icon btn-danger" onClick={() => setConfirmAction({ type: 'webhook', id: wh.id })}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="webhook-item-meta">
                      <div className="webhook-events-badges">
                        {wh.events.map(ev => (
                          <span key={ev} className="webhook-event-badge">{ev}</span>
                        ))}
                      </div>
                      <div className="webhook-secret-display">
                        <span className="meta-lbl">Secret:</span>
                        <code className="secret-code" onClick={() => copyToClipboard(wh.secret)} title="Hacer clic para copiar secret de validación">
                          {wh.secret.substring(0, 15)}...
                        </code>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DOCUMENTATION PANEL */}
      <div className="glass-card mt-4">
        <div className="card-header">
          <ShieldCheck size={18} className="text-success" />
          <h2>Guía rápida de integración REST API</h2>
        </div>
        <div className="docs-quick-guide">
          <p>Para enviar mensajes de WhatsApp directamente desde las fichas de tu CRM, realiza la siguiente solicitud HTTP:</p>
          <pre className="docs-code-snippet">
{`POST /functions/v1/crm-api/v1/messages/send
Headers:
  Authorization: Bearer <TU_API_KEY>
  Content-Type: application/json

Body:
{
  "number_id": "whatsapp_number_instance_uuid",
  "recipient_phone": "573000000000",
  "text": "Hola, este es un mensaje automatizado desde nuestro CRM corporativo."
}`}
          </pre>
          <div className="docs-alert-box">
            <ShieldAlert size={16} className="flex-shrink-0 text-warning" />
            <span>Asegúrate de configurar la firma criptográfica en tu CRM usando la clave secreta (Webhook Secret) para certificar que cada actualización de chat provenga legítimamente de ZonaWa.</span>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={() =>
          confirmAction?.type === 'key'
            ? handleRevokeApiKey(confirmAction.id)
            : handleRevokeWebhook(confirmAction.id)
        }
        title={confirmAction?.type === 'key' ? 'Revocar API Key' : 'Eliminar Webhook'}
        message={
          confirmAction?.type === 'key'
            ? '¿Estás seguro de que deseas revocar esta API Key? Las integraciones conectadas perderán el acceso.'
            : '¿Deseas eliminar esta suscripción a webhook? El CRM dejará de recibir actualizaciones.'
        }
        confirmLabel="Confirmar"
      />
    </div>
  )
}
