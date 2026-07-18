import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../components/Toast'
import { Bot, Save, Loader2, Plus, Edit, Trash2, ArrowLeft, Smartphone } from 'lucide-react'

const PROVIDER_MODELS = {
  openai: [
    { id: 'gpt-4o-mini', label: 'GPT-4o Mini' },
    { id: 'gpt-4o', label: 'GPT-4o' }
  ],
  claude: [
    { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
    { id: 'claude-opus-4-7', label: 'Claude Opus 4.7' }
  ],
  gemini: [
    { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
    { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' }
  ],
  groq: [
    { id: 'llama3-8b-8192', label: 'Llama 3 8B' },
    { id: 'llama3-70b-8192', label: 'Llama 3 70B' }
  ]
}

const AVAILABLE_RULES = [
  { key: 'short_clear', label: 'Responde corto y claro', desc: 'El bot será conciso, directo al grano y evitará respuestas extensas.' },
  { key: 'max_3_lines', label: 'Máximo 3 líneas', desc: 'Limita respuestas a un máximo de 3 líneas salvo que pidan detalle.' },
  { key: 'short_questions', label: 'Haz preguntas cortas', desc: 'Fórmula preguntas breves para guiar al cliente de forma interactiva.' },
  { key: 'avoid_repetition', label: 'Evita repetir información', desc: 'No repetirá explicaciones o respuestas previas.' },
  { key: 'natural_tone', label: 'Mantén tono natural', desc: 'Conversación amigable, humana y fluida.' },
  { key: 'ask_if_missing', label: 'Pregunta si falta información', desc: 'Si hay dudas o consultas incompletas, indagará antes de responder.' }
]

export default function Agents() {
  const { user } = useAuth()
  const { toast } = useToast()
  
  const [agents, setAgents] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [activeProviders, setActiveProviders] = useState([])
  
  // State for CRUD flow: editingAgent === null means listing, otherwise represents edit or create mode
  const [isEditing, setIsEditing] = useState(false)
  const [editingAgent, setEditingAgent] = useState(null) // null means new, object means editing
  const [form, setForm] = useState({
    name: '',
    role_prompt: '',
    model: 'gpt-4o-mini',
    rules: [],
    temperature: 0.7,
    max_tokens: 300
  })

  useEffect(() => {
    if (user) {
      fetchAgents()
      fetchActiveProviders()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  async function fetchAgents() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('agents')
        .select(`
          *,
          bot_configurations (
            whatsapp_numbers (
              display_name,
              phone_number
            )
          )
        `)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
      if (error) throw error
      setAgents(data || [])
    } catch (err) {
      toast({ message: `Error al cargar agentes: ${err.message}`, type: 'error' })
    } finally {
      setLoading(false)
    }
  }

  async function fetchActiveProviders() {
    try {
      const { data } = await supabase
        .from('ai_connections')
        .select('provider')
        .eq('user_id', user.id)
        .eq('is_active', true)
      
      const providers = data ? data.map(d => d.provider) : []
      setActiveProviders(providers)
    } catch (err) {
      console.error('Error fetching active providers:', err)
    }
  }

  const handleEdit = (agent) => {
    setEditingAgent(agent)
    setForm({
      name: agent.name || '',
      role_prompt: agent.role_prompt || '',
      model: agent.model || 'gpt-4o-mini',
      rules: agent.rules || [],
      temperature: agent.temperature || 0.7,
      max_tokens: agent.max_tokens || 300
    })
    setIsEditing(true)
  }

  const handleCreateNew = () => {
    setEditingAgent(null)
    
    // Choose a default model that matches their active providers if possible
    let defaultModel = 'gpt-4o-mini'
    if (activeProviders.length > 0) {
      const firstProv = activeProviders[0]
      if (PROVIDER_MODELS[firstProv] && PROVIDER_MODELS[firstProv].length > 0) {
        defaultModel = PROVIDER_MODELS[firstProv][0].id
      }
    }

    setForm({
      name: '',
      role_prompt: '',
      model: defaultModel,
      rules: [],
      temperature: 0.7,
      max_tokens: 300
    })
    setIsEditing(true)
  }

  const handleDelete = async (agent) => {
    if (!confirm(`¿Eliminar el agente "${agent.name}"? Esta acción no se puede deshacer y desvinculará los bots que lo utilicen.`)) return
    
    try {
      const { error } = await supabase
        .from('agents')
        .delete()
        .eq('id', agent.id)
      
      if (error) throw error
      toast({ message: 'Agente eliminado correctamente', type: 'success' })
      fetchAgents()
    } catch (err) {
      toast({ message: `Error al eliminar agente: ${err.message}`, type: 'error' })
    }
  }

  const toggleRule = (ruleKey) => {
    setForm(prev => {
      const currentRules = prev.rules || []
      const nextRules = currentRules.includes(ruleKey)
        ? currentRules.filter(r => r !== ruleKey)
        : [...currentRules, ruleKey]
      return { ...prev, rules: nextRules }
    })
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.role_prompt.trim()) {
      toast({ message: 'Por favor, completa los campos requeridos.', type: 'warning' })
      return
    }

    setSaving(true)
    try {
      const payload = {
        user_id: user.id,
        name: form.name,
        role_prompt: form.role_prompt,
        model: form.model,
        rules: form.rules,
        temperature: parseFloat(form.temperature),
        max_tokens: parseInt(form.max_tokens)
      }

      if (editingAgent) {
        // Update
        const { error } = await supabase
          .from('agents')
          .update(payload)
          .eq('id', editingAgent.id)
        if (error) throw error
        toast({ message: 'Agente actualizado correctamente.', type: 'success' })
      } else {
        // Insert
        const { error } = await supabase
          .from('agents')
          .insert(payload)
        if (error) throw error
        toast({ message: 'Nuevo Agente creado correctamente.', type: 'success' })
      }
      setIsEditing(false)
      fetchAgents()
    } catch (err) {
      toast({ message: `Error al guardar agente: ${err.message}`, type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // Helper to compile the list of selectable models
  const getSelectableModels = () => {
    if (activeProviders.length > 0) {
      return activeProviders.flatMap(p => PROVIDER_MODELS[p] || [])
    }
    return Object.values(PROVIDER_MODELS).flat()
  }

  return (
    <div className="page">
      {isEditing ? (
        // FORMULARIO DE EDICIÓN / DETALLES INLINE
        <>
          <div className="page-header" style={{ marginBottom: '16px' }}>
            <div>
              <button 
                className="back-btn" 
                onClick={() => setIsEditing(false)}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', color: 'var(--text-2)', cursor: 'pointer', fontSize: '0.85rem', marginBottom: '8px' }}
              >
                <ArrowLeft size={14} /> Volver a los Agentes
              </button>
              <h1 className="page-title">{editingAgent ? `Editar Agente: ${editingAgent.name}` : 'Crear Nuevo Agente'}</h1>
              <p className="page-subtitle">Configura la personalidad y reglas de comportamiento de tu IA</p>
            </div>
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            
            {/* Identidad del Agente */}
            <div className="glass-card settings-section" style={{ padding: '20px' }}>
              <h2 className="section-title">Identidad del Agente</h2>
              <div className="form-group mb-3">
                <label>Nombre del Agente</label>
                <input
                  type="text"
                  placeholder="ej: Agente de Soporte Comercial, Bot de Reservas"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Prompt del Sistema (System Prompt / Instrucciones de Rol)</label>
                <textarea
                  rows={6}
                  placeholder="Eres un agente de ventas amable especializado en calzado deportivo. Debes saludar brevemente..."
                  value={form.role_prompt}
                  onChange={e => setForm({ ...form, role_prompt: e.target.value })}
                  required
                />
                <small style={{ color: 'var(--text-3)', fontSize: '0.72rem', display: 'block', marginTop: '4px' }}>
                  💡 Este prompt define el rol y límites de la conversación. Sé lo más claro y específico posible sobre qué debe responder y qué no.
                </small>
              </div>
            </div>

            {/* Configuración de Modelo */}
            <div className="glass-card settings-section" style={{ padding: '20px' }}>
              <h2 className="section-title">Configuración del Modelo de IA</h2>
              <div className="form-group">
                <label>Modelo LLM</label>
                <select
                  value={form.model}
                  onChange={e => setForm({ ...form, model: e.target.value })}
                  style={{ width: '100%', padding: '10px', borderRadius: '6px', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border)', color: 'var(--text-1)' }}
                >
                  {getSelectableModels().map(m => (
                    <option key={m.id} value={m.id}>{m.label} ({m.id})</option>
                  ))}
                </select>
                <small style={{ color: 'var(--text-3)', fontSize: '0.72rem', display: 'block', marginTop: '6px' }}>
                  💡 Para ver modelos de otros proveedores, asegúrate de activar y guardar tus credenciales en el módulo de <strong>Conexiones IA</strong>.
                </small>
              </div>
            </div>

            {/* Reglas de Negocio */}
            <div className="glass-card settings-section" style={{ padding: '20px' }}>
              <h2 className="section-title">Reglas de Negocio Preconfiguradas</h2>
              <p className="section-desc" style={{ fontSize: '0.78rem', color: 'var(--text-2)', marginBottom: '16px' }}>
                Habilita las reglas preconfiguradas que se inyectarán de forma transparente en el prompt del sistema para controlar el formato de respuestas de la IA.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
                {AVAILABLE_RULES.map(rule => {
                  const isActive = form.rules?.includes(rule.key)
                  return (
                    <div 
                      key={rule.key} 
                      onClick={() => toggleRule(rule.key)}
                      className={`rule-card-toggle ${isActive ? 'active' : ''}`}
                      style={{
                        background: isActive ? 'rgba(99, 102, 241, 0.05)' : 'rgba(255, 255, 255, 0.01)',
                        border: isActive ? '1px solid rgba(99, 102, 241, 0.3)' : '1px solid var(--border-glass)',
                        padding: '12px',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.85rem', color: isActive ? 'var(--primary-light)' : 'var(--text-1)' }}>{rule.label}</strong>
                        <div className={`toggle-switch ${isActive ? 'on' : ''}`} style={{ transform: 'scale(0.8)', pointerEvents: 'none' }}>
                          <span className="toggle-knob" />
                        </div>
                      </div>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-3)', lineHeight: '1.2' }}>{rule.desc}</span>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Parámetros del Modelo */}
            <div className="glass-card settings-section" style={{ padding: '20px' }}>
              <h2 className="section-title">Parámetros del Modelo</h2>
              <div className="form-row">
                <div className="form-group">
                  <label>Temperatura: <strong>{form.temperature}</strong></label>
                  <input
                    type="range"
                    min="0"
                    max="1.2"
                    step="0.1"
                    value={form.temperature}
                    onChange={e => setForm({ ...form, temperature: parseFloat(e.target.value) })}
                    style={{ accentColor: 'var(--primary)', cursor: 'pointer' }}
                  />
                  <div className="range-labels"><span>Preciso</span><span>Creativo</span></div>
                </div>
                <div className="form-group">
                  <label>Tokens Máximos</label>
                  <input
                    type="number"
                    min="100"
                    max="4000"
                    value={form.max_tokens}
                    onChange={e => setForm({ ...form, max_tokens: parseInt(e.target.value) || 300 })}
                  />
                  <small style={{ color: 'var(--text-3)', fontSize: '0.72rem', display: 'block', marginTop: '2px' }}>
                    💡 Configuración recomendada: 300–500 tokens para respuestas breves en chat.
                  </small>
                </div>
              </div>
            </div>

            {/* Botones de Guardar / Cancelar */}
            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button type="submit" className="btn-primary" style={{ flex: 1 }} disabled={saving}>
                {saving ? <><Loader2 size={16} className="spin" /> Guardando…</> : <><Save size={16} /> Guardar Agente</>}
              </button>
              <button type="button" className="btn-outline" style={{ flex: 1 }} onClick={() => setIsEditing(false)}>
                Cancelar
              </button>
            </div>

          </form>
        </>
      ) : (
        // VISTA PRINCIPAL: LISTADO DE AGENTES
        <>
          <div className="page-header">
            <div>
              <h1 className="page-title">Agentes</h1>
              <p className="page-subtitle">Crea y administra perfiles de respuesta de IA reutilizables para tus números de WhatsApp</p>
            </div>
            <button className="btn-primary" onClick={handleCreateNew}>
              <Plus size={18} /> Crear Agente
            </button>
          </div>

          {loading ? (
            <div className="loading-state"><Loader2 size={32} className="spin" /></div>
          ) : agents.length === 0 ? (
            <div className="empty-page">
              <Bot size={56} style={{ color: 'var(--warning)', opacity: 0.6 }} />
              <h2>No hay agentes configurados</h2>
              <p>Crea tu primer agente de IA para personalizar la personalidad de respuesta de tus bots.</p>
              <button className="btn-primary" onClick={handleCreateNew}>
                <Plus size={18} /> Crear Agente
              </button>
            </div>
          ) : (
            <div className="numbers-grid">
              {agents.map(agent => {
                // Check if agent is associated with a WhatsApp number
                const isAssociated = agent.bot_configurations && agent.bot_configurations.length > 0;
                
                return (
                  <div key={agent.id} className="number-card glass-card animate-fade-in" style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '14px', justifyContent: 'space-between' }}>
                    
                    {/* Cabecera de la tarjeta */}
                    <div style={{ display: 'flex', justifySpace: 'between', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <h3 className="number-name" style={{ fontSize: '1.05rem', fontWeight: '700', color: 'var(--text-1)' }}>{agent.name}</h3>
                        <span className="provider-badge" style={{ fontSize: '0.68rem', background: 'rgba(255,255,255,0.05)', color: 'var(--text-2)', padding: '2px 6px', borderRadius: '4px', marginTop: '4px', display: 'inline-block' }}>
                          Modelo: {agent.model}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button className="icon-btn" onClick={() => handleEdit(agent)}>
                          <Edit size={16} />
                        </button>
                        <button className="icon-btn danger" onClick={() => handleDelete(agent)}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Teléfono Asociado Visualizador */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: isAssociated ? 'rgba(16, 185, 129, 0.05)' : 'rgba(239, 68, 68, 0.05)',
                      border: isAssociated ? '1px solid rgba(16, 185, 129, 0.15)' : '1px solid rgba(239, 68, 68, 0.15)',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      fontSize: '0.78rem'
                    }}>
                      <Smartphone size={14} className={isAssociated ? 'text-success' : 'text-danger'} />
                      <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {isAssociated ? (
                          <>
                            <span style={{ color: 'var(--text-2)' }}>Activo en: </span>
                            <strong style={{ color: 'var(--text-1)' }}>
                              {agent.bot_configurations.map(config => config.whatsapp_numbers?.display_name || 'Desconocido').join(', ')}
                            </strong>
                          </>
                        ) : (
                          <span style={{ color: 'var(--text-3)', fontStyle: 'italic' }}>Sin número asociado (Inactivo)</span>
                        )}
                      </div>
                    </div>

                    {/* Prompt Resumen */}
                    <div style={{ flex: '1 0 auto' }}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-3)', fontWeight: '600', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>
                        System Prompt
                      </span>
                      <p style={{
                        fontSize: '0.8rem',
                        color: 'var(--text-2)',
                        margin: 0,
                        lineHeight: '1.4',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        lineClamp: 3,
                        overflow: 'hidden',
                        height: '3.6em' // fixes height for alignment
                      }}>
                        {agent.role_prompt}
                      </p>
                    </div>

                    {/* Parámetros */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.15)', padding: '8px 12px', borderRadius: '6px', fontSize: '0.75rem', border: '1px solid rgba(255,255,255,0.02)' }}>
                      <div>
                        <span style={{ color: 'var(--text-3)' }}>Temp:</span> <strong style={{ color: 'var(--text-1)' }}>{agent.temperature}</strong>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-3)' }}>Max Tokens:</span> <strong style={{ color: 'var(--text-1)' }}>{agent.max_tokens}</strong>
                      </div>
                    </div>

                    {/* Reglas Activas */}
                    <div>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-3)', fontWeight: '600', textTransform: 'uppercase', display: 'block', marginBottom: '6px' }}>
                        Reglas Activas ({agent.rules?.length || 0})
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {agent.rules?.length > 0 ? (
                          agent.rules.map(rk => {
                            const r = AVAILABLE_RULES.find(rule => rule.key === rk)
                            return (
                              <span key={rk} className="tag tag-primary" style={{ fontSize: '0.62rem', padding: '2px 6px' }}>
                                {r?.label || rk}
                              </span>
                            )
                          })
                        ) : (
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-3)', fontStyle: 'italic' }}>Sin reglas activas</span>
                        )}
                      </div>
                    </div>

                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
