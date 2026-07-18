import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../components/Toast'
import { Sparkles, Save, Loader2, Plus, Edit, Trash2, Sliders, Tag, X, Bot, ArrowRight, Smartphone, ShieldCheck } from 'lucide-react'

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
  
  // Navigation Tabs State
  const [activeTab, setActiveTab] = useState('profiles') // 'profiles' | 'association'

  // Tab 1: Agents CRUD State
  const [agents, setAgents] = useState([])
  const [loadingAgents, setLoadingAgents] = useState(true)
  const [savingAgent, setSavingAgent] = useState(false)
  const [activeProviders, setActiveProviders] = useState([])
  const [editingAgent, setEditingAgent] = useState(null) // null = new, object = edit
  const [isEditing, setIsEditing] = useState(false)
  const [agentForm, setAgentForm] = useState({
    name: '', role_prompt: '', model: 'gpt-4o-mini', rules: [],
    temperature: 0.7, max_tokens: 300
  })

  // Tab 2: Association State
  const [numbers, setNumbers] = useState([])
  const [connections, setConnections] = useState([])
  const [selectedNumber, setSelectedNumber] = useState('')
  const [loadingConfig, setLoadingConfig] = useState(false)
  const [savingConfig, setSavingConfig] = useState(false)
  const [configForm, setConfigForm] = useState({
    connection_id: '',
    agent_id: '',
    trigger_mode: 'all',
    triggers: [],
    handoff_triggers: ['humano', 'asesor', 'soporte'],
    fallback_message: 'Lo siento, no pude procesar tu solicitud.',
    respond_saved_contacts: true,
    unsaved_contacts_action: 'respond',
    inactivity_wait_minutes: 30
  })
  const [triggerInput, setTriggerInput] = useState('')
  const [handoffInput, setHandoffInput] = useState('')

  useEffect(() => {
    if (user) {
      fetchAgents()
      fetchActiveProviders()
      fetchNumbers()
      fetchConnections()
    }
  }, [user])

  useEffect(() => {
    if (selectedNumber) {
      loadBotConfig(selectedNumber)
    } else {
      setConfigForm({
        connection_id: '', agent_id: '', trigger_mode: 'all', triggers: [],
        handoff_triggers: ['humano', 'asesor', 'soporte'],
        fallback_message: 'Lo siento, no pude procesar tu solicitud.',
        respond_saved_contacts: true, unsaved_contacts_action: 'respond',
        inactivity_wait_minutes: 30
      })
    }
  }, [selectedNumber])

  // ==========================================
  // API FETCH FUNCTIONS
  // ==========================================
  async function fetchAgents() {
    setLoadingAgents(true)
    try {
      const { data, error } = await supabase
        .from('agents')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
      if (error) throw error
      setAgents(data || [])
    } catch (err) {
      toast({ message: `Error al cargar agentes: ${err.message}`, type: 'error' })
    } finally {
      setLoadingAgents(false)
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

  async function fetchNumbers() {
    try {
      const { data } = await supabase
        .from('whatsapp_numbers')
        .select('id, display_name, phone_number')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
      setNumbers(data || [])
    } catch (err) {
      console.error('Error fetching numbers:', err)
    }
  }

  async function fetchConnections() {
    try {
      const { data } = await supabase
        .from('ai_connections')
        .select('id, nickname, provider')
        .eq('user_id', user.id)
        .eq('is_active', true)
      setConnections(data || [])
    } catch (err) {
      console.error('Error fetching connections:', err)
    }
  }

  async function loadBotConfig(numberId) {
    setLoadingConfig(true)
    try {
      const { data, error } = await supabase
        .from('bot_configurations')
        .select('*')
        .eq('number_id', numberId)
        .maybeSingle()

      if (error) throw error

      if (data) {
        setConfigForm({
          connection_id: data.connection_id || '',
          agent_id: data.agent_id || '',
          trigger_mode: data.trigger_mode || 'all',
          triggers: data.triggers || [],
          handoff_triggers: data.handoff_triggers || ['humano', 'asesor', 'soporte'],
          fallback_message: data.fallback_message || 'Lo siento, no pude procesar tu solicitud.',
          respond_saved_contacts: data.respond_saved_contacts !== false,
          unsaved_contacts_action: data.unsaved_contacts_action || 'respond',
          inactivity_wait_minutes: data.inactivity_wait_minutes || 30
        })
      } else {
        setConfigForm({
          connection_id: '', agent_id: '', trigger_mode: 'all', triggers: [],
          handoff_triggers: ['humano', 'asesor', 'soporte'],
          fallback_message: 'Lo siento, no pude procesar tu solicitud.',
          respond_saved_contacts: true, unsaved_contacts_action: 'respond',
          inactivity_wait_minutes: 30
        })
      }
    } catch (err) {
      toast({ message: `Error al cargar configuración: ${err.message}`, type: 'error' })
    } finally {
      setLoadingConfig(false)
    }
  }

  // ==========================================
  // TAB 1: AGENT CRUD HANDLERS
  // ==========================================
  const handleEditAgent = (agent) => {
    setEditingAgent(agent)
    setAgentForm({
      name: agent.name || '',
      role_prompt: agent.role_prompt || '',
      model: agent.model || 'gpt-4o-mini',
      rules: agent.rules || [],
      temperature: agent.temperature || 0.7,
      max_tokens: agent.max_tokens || 300
    })
    setIsEditing(true)
  }

  const handleAddNewAgent = () => {
    setEditingAgent(null)
    setAgentForm({
      name: '', role_prompt: '', model: 'gpt-4o-mini', rules: [],
      temperature: 0.7, max_tokens: 300
    })
    setIsEditing(true)
  }

  const toggleAgentRule = (ruleKey) => {
    setAgentForm(prev => {
      const currentRules = prev.rules || []
      const nextRules = currentRules.includes(ruleKey)
        ? currentRules.filter(r => r !== ruleKey)
        : [...currentRules, ruleKey]
      return { ...prev, rules: nextRules }
    })
  }

  async function handleSaveAgent(e) {
    e.preventDefault()
    setSavingAgent(true)
    try {
      const payload = {
        user_id: user.id,
        name: agentForm.name,
        role_prompt: agentForm.role_prompt,
        model: agentForm.model,
        rules: agentForm.rules,
        temperature: parseFloat(agentForm.temperature),
        max_tokens: parseInt(agentForm.max_tokens),
        updated_at: new Date().toISOString()
      }

      if (editingAgent) {
        // Update
        const { error } = await supabase
          .from('agents')
          .update(payload)
          .eq('id', editingAgent.id)
        if (error) throw error
        toast({ message: 'Agente actualizado correctamente', type: 'success' })
      } else {
        // Create
        const { error } = await supabase
          .from('agents')
          .insert(payload)
        if (error) throw error
        toast({ message: 'Agente creado correctamente', type: 'success' })
      }

      setIsEditing(false)
      fetchAgents()
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setSavingAgent(false)
    }
  }

  async function handleDeleteAgent(id) {
    if (!confirm('¿Estás seguro de que deseas eliminar este Agente de IA? Si está asignado a un teléfono, el bot podría dejar de responder.')) return
    try {
      const { error } = await supabase
        .from('agents')
        .delete()
        .eq('id', id)
      if (error) throw error
      fetchAgents()
      toast({ message: 'Agente eliminado correctamente', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    }
  }

  // ==========================================
  // TAB 2: ASSOCIATION HANDLERS
  // ==========================================
  const addTriggerWord = (e) => {
    e.preventDefault()
    const word = triggerInput.trim().toLowerCase()
    if (!word) return
    if (configForm.triggers.includes(word)) {
      toast({ message: 'El disparador ya existe', type: 'warning' })
      return
    }
    setConfigForm(prev => ({ ...prev, triggers: [...prev.triggers, word] }))
    setTriggerInput('')
  }

  const removeTriggerWord = (word) => {
    setConfigForm(prev => ({ ...prev, triggers: prev.triggers.filter(w => w !== word) }))
  }

  const addHandoffWord = (e) => {
    e.preventDefault()
    const word = handoffInput.trim().toLowerCase()
    if (!word) return
    if (configForm.handoff_triggers.includes(word)) {
      toast({ message: 'La palabra de handoff ya existe', type: 'warning' })
      return
    }
    setConfigForm(prev => ({ ...prev, handoff_triggers: [...prev.handoff_triggers, word] }))
    setHandoffInput('')
  }

  const removeHandoffWord = (word) => {
    setConfigForm(prev => ({ ...prev, handoff_triggers: prev.handoff_triggers.filter(w => w !== word) }))
  }

  async function handleSaveBotConfig(e) {
    e.preventDefault()
    if (!selectedNumber) return
    setSavingConfig(true)
    try {
      const payload = {
        number_id: selectedNumber,
        connection_id: configForm.connection_id || null,
        agent_id: configForm.agent_id || null,
        trigger_mode: configForm.trigger_mode,
        triggers: configForm.triggers,
        handoff_triggers: configForm.handoff_triggers,
        fallback_message: configForm.fallback_message,
        respond_saved_contacts: configForm.respond_saved_contacts,
        unsaved_contacts_action: configForm.unsaved_contacts_action,
        inactivity_wait_minutes: parseInt(configForm.inactivity_wait_minutes) || 30,
        updated_at: new Date().toISOString()
      }

      const { error } = await supabase
        .from('bot_configurations')
        .upsert(payload)

      if (error) throw error
      toast({ message: 'Asociación y configuración guardada', type: 'success' })
    } catch (err) {
      toast({ message: err.message, type: 'error' })
    } finally {
      setSavingConfig(false)
    }
  }

  // Helper arrays for models select
  const getModelsList = () => {
    return Object.values(PROVIDER_MODELS).flat()
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Módulo de Agentes</h1>
          <p className="page-subtitle">Diseña la personalidad de tu IA y asóciala a tus números de WhatsApp</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="auth-tabs nav-tabs-menu">
        <button className={`auth-tab ${activeTab === 'profiles' ? 'active' : ''}`} onClick={() => { setActiveTab('profiles'); setIsEditing(false) }}>
          Perfiles de Agente
        </button>
        <button className={`auth-tab ${activeTab === 'association' ? 'active' : ''}`} onClick={() => setActiveTab('association')}>
          Asignación a Teléfonos
        </button>
      </div>

      {/* TAB 1: PROFILES */}
      {activeTab === 'profiles' && (
        <div className="tab-content-area">
          {!isEditing ? (
            <div className="glass-card">
              <div className="flex-row-header-action mb-4">
                <div className="header-txt-block">
                  <h2>Tus Agentes configurados</h2>
                  <p>Agentes que definen cómo responde el LLM (temperatura, prompts y reglas).</p>
                </div>
                <button type="button" className="btn-primary" onClick={handleAddNewAgent}>
                  <Plus size={16} /> Crear Agente
                </button>
              </div>

              {loadingAgents ? (
                <div className="loading-container"><Loader2 size={32} className="spin" /></div>
              ) : agents.length === 0 ? (
                <div className="empty-state-message py-5">No tienes agentes creados. Empieza creando tu primer agente.</div>
              ) : (
                <div className="grid-cards-container mt-3">
                  {agents.map(agent => (
                    <div key={agent.id} className="agent-item-card-box border-glass p-4 rounded-lg bg-card-glow relative">
                      <div className="card-lbl-row mb-3 flex items-center justify-between">
                        <h3 className="text-lg font-bold text-gray-200">{agent.name}</h3>
                        <div className="flex gap-2">
                          <button type="button" className="btn-icon" onClick={() => handleEditAgent(agent)}>
                            <Edit size={14} />
                          </button>
                          <button type="button" className="btn-icon btn-danger" onClick={() => handleDeleteAgent(agent.id)}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                      
                      <div className="badge-details-list flex flex-wrap gap-2 mb-3">
                        <span className="badge-pill-item-grey">{agent.model}</span>
                        <span className="badge-pill-item-grey">Temp: {agent.temperature}</span>
                        <span className="badge-pill-item-grey">Max Tokens: {agent.max_tokens}</span>
                      </div>

                      <p className="prompt-meta-preview-lbl text-xs text-gray-400 line-clamp-3 bg-black bg-opacity-20 p-2.5 rounded">
                        {agent.role_prompt}
                      </p>

                      {agent.rules && agent.rules.length > 0 && (
                        <div className="mt-3">
                          <span className="text-xs text-gray-400 font-bold block mb-1">Reglas ({agent.rules.length}):</span>
                          <div className="flex flex-wrap gap-1">
                            {agent.rules.map(rk => (
                              <span key={rk} className="rule-micro-badge text-[10px] bg-indigo-900 bg-opacity-30 border border-indigo-800 text-indigo-300 px-2 py-0.5 rounded">
                                {AVAILABLE_RULES.find(r => r.key === rk)?.label || rk}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* AGENT FORM (EDIT/NEW) */
            <form onSubmit={handleSaveAgent} className="glass-card max-w-3xl mx-auto">
              <div className="form-header-with-back flex items-center gap-3 mb-4">
                <button type="button" className="btn-icon" onClick={() => setIsEditing(false)}>
                  <X size={18} />
                </button>
                <h2>{editingAgent ? `Editar Agente: ${editingAgent.name}` : 'Crear Nuevo Agente de IA'}</h2>
              </div>

              <div className="form-group mb-3">
                <label>Nombre del Agente</label>
                <input
                  type="text"
                  placeholder="ej: Agente de Soporte Técnico"
                  value={agentForm.name}
                  onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))} // wait form is mapped to agentForm. Let's fix this in hook:
                  onChange={(e) => setAgentForm(prev => ({ ...prev, name: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group mb-3">
                <label>Prompt del Sistema (Instrucciones de Comportamiento)</label>
                <textarea
                  rows={6}
                  placeholder="Eres un agente de soporte especializado en ZonaWa. Debes ser amable, usar emoticonos y presentarte..."
                  value={agentForm.role_prompt}
                  onChange={(e) => setAgentForm(prev => ({ ...prev, role_prompt: e.target.value }))}
                  required
                />
              </div>

              <div className="form-row mb-3">
                <div className="form-group">
                  <label>Modelo LLM</label>
                  <select
                    value={agentForm.model}
                    onChange={(e) => setAgentForm(prev => ({ ...prev, model: e.target.value }))}
                  >
                    {getModelsList().map(m => (
                      <option key={m.id} value={m.id}>{m.label} ({m.id})</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Temperatura ({agentForm.temperature})</label>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.1"
                    value={agentForm.temperature}
                    onChange={(e) => setAgentForm(prev => ({ ...prev, temperature: parseFloat(e.target.value) }))}
                  />
                  <small>Valores bajos: más consistente. Valores altos: más creativo.</small>
                </div>
              </div>

              <div className="form-group mb-3">
                <label>Tokens Máximos por Respuesta</label>
                <input
                  type="number"
                  min="50"
                  max="2000"
                  value={agentForm.max_tokens}
                  onChange={(e) => setAgentForm(prev => ({ ...prev, max_tokens: parseInt(e.target.value) || 300 }))}
                  required
                />
              </div>

              <div className="form-group mb-4">
                <label>Reglas de Negocio Preestablecidas</label>
                <div className="rules-checkbox-grid">
                  {AVAILABLE_RULES.map(rule => {
                    const isChecked = (agentForm.rules || []).includes(rule.key)
                    return (
                      <div key={rule.key} className={`rule-option-item-card ${isChecked ? 'active' : ''}`} onClick={() => toggleAgentRule(rule.key)}>
                        <div className="rule-chk-box">
                          <input type="checkbox" checked={isChecked} readOnly />
                        </div>
                        <div className="rule-txt">
                          <strong>{rule.label}</strong>
                          <p>{rule.desc}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-4 border-t border-glass pt-3">
                <button type="button" className="btn-secondary" onClick={() => setIsEditing(false)}>Cancelar</button>
                <button type="submit" className="btn-primary" disabled={savingAgent}>
                  {savingAgent ? <><Loader2 size={16} className="spin mr-2" /> Guardando…</> : <><Save size={16} className="mr-2" /> Guardar Agente</>}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: ASSOCIATION */}
      {activeTab === 'association' && (
        <div className="tab-content-area">
          <div className="glass-card">
            <div className="card-header">
              <Smartphone size={18} />
              <h2>Configurar Respuestas de IA por Teléfono</h2>
            </div>
            
            <p className="card-description mb-4">
              Selecciona uno de tus teléfonos de WhatsApp conectados y configúrale su Agente de IA, la Conexión a la API y el comportamiento del bot en el chat.
            </p>

            <div className="form-group mb-4">
              <label>Seleccionar Número de WhatsApp</label>
              <select value={selectedNumber} onChange={(e) => setSelectedNumber(e.target.value)}>
                <option value="">-- Elige un número de WhatsApp --</option>
                {numbers.map(num => (
                  <option key={num.id} value={num.id}>{num.display_name} ({num.phone_number})</option>
                ))}
              </select>
            </div>

            {selectedNumber && (
              <form onSubmit={handleSaveBotConfig} className="bot-config-active-form animate-fade-in border-t border-glass pt-4">
                {loadingConfig ? (
                  <div className="loading-container py-5"><Loader2 size={32} className="spin" /> Cargando configuración...</div>
                ) : (
                  <>
                    <div className="grid-two-cols mb-4">
                      {/* Connection and Agent Selection */}
                      <div className="form-group">
                        <label>Proveedor/Conexión de IA Activo</label>
                        <select
                          value={configForm.connection_id}
                          onChange={(e) => setConfigForm(prev => ({ ...prev, connection_id: e.target.value }))}
                          required
                        >
                          <option value="">-- Selecciona Conexión IA --</option>
                          {connections.map(conn => (
                            <option key={conn.id} value={conn.id}>{conn.nickname} ({conn.provider})</option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group">
                        <label>Perfil del Agente de IA</label>
                        <select
                          value={configForm.agent_id}
                          onChange={(e) => setConfigForm(prev => ({ ...prev, agent_id: e.target.value }))}
                          required
                        >
                          <option value="">-- Selecciona Agente --</option>
                          {agents.map(agent => (
                            <option key={agent.id} value={agent.id}>{agent.name} ({agent.model})</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid-two-cols mb-4">
                      {/* Inactivity Wait and Trigger Mode */}
                      <div className="form-group">
                        <label>Tiempo de espera para reactivar bot (Minutos)</label>
                        <input
                          type="number"
                          min="1"
                          max="1440"
                          value={configForm.inactivity_wait_minutes}
                          onChange={(e) => setConfigForm(prev => ({ ...prev, inactivity_wait_minutes: parseInt(e.target.value) || 30 }))}
                          required
                        />
                        <small>Minutos transcurridos sin mensajes para que el bot vuelva a responder de forma automática tras el silencio de un agente humano.</small>
                      </div>

                      <div className="form-group">
                        <label>Modo de Disparador del Bot (Trigger Mode)</label>
                        <select
                          value={configForm.trigger_mode}
                          onChange={(e) => setConfigForm(prev => ({ ...prev, trigger_mode: e.target.value }))}
                          required
                        >
                          <option value="all">Responder a todos los mensajes (Siempre activo)</option>
                          <option value="keyword">Responder solo con palabras clave (Keywords)</option>
                        </select>
                      </div>
                    </div>

                    {/* Conditional Triggers List for Keyword Mode */}
                    {configForm.trigger_mode === 'keyword' && (
                      <div className="form-group mb-4 bg-black bg-opacity-20 p-4 rounded-lg">
                        <label>Palabras clave para disparar el bot (Trigger Keywords)</label>
                        <div className="form-inline-row mt-1">
                          <input
                            type="text"
                            placeholder="ej: cotizar, precio, informacion"
                            value={triggerInput}
                            onChange={(e) => setTriggerInput(e.target.value)}
                            id="trigger-input-val"
                          />
                          <button type="button" className="btn-secondary" onClick={addTriggerWord}>Agregar</button>
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {configForm.triggers.length === 0 ? (
                            <span className="text-xs text-gray-500">Agrega palabras clave. El bot se activará únicamente si el usuario escribe alguna de estas.</span>
                          ) : (
                            configForm.triggers.map(word => (
                              <span key={word} className="badge-pill-item-grey flex items-center gap-1.5 bg-indigo-900 bg-opacity-40 text-indigo-300">
                                {word}
                                <X size={12} className="cursor-pointer text-gray-400 hover:text-red-400" onClick={() => removeTriggerWord(word)} />
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    <div className="grid-two-cols mb-4">
                      {/* Handoff triggers */}
                      <div className="form-group">
                        <label>Disparadores de Silencio / Handoff a Humano</label>
                        <div className="form-inline-row mt-1">
                          <input
                            type="text"
                            placeholder="ej: humano, asesor, ayuda"
                            value={handoffInput}
                            onChange={(e) => setHandoffInput(e.target.value)}
                            id="handoff-input-val"
                          />
                          <button type="button" className="btn-secondary" onClick={addHandoffWord}>Agregar</button>
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {configForm.handoff_triggers.map(word => (
                            <span key={word} className="badge-pill-item-grey flex items-center gap-1.5 bg-red-950 bg-opacity-40 text-red-300">
                              {word}
                              <X size={12} className="cursor-pointer text-gray-400 hover:text-red-400" onClick={() => removeHandoffWord(word)} />
                            </span>
                          ))}
                        </div>
                        <small>Palabras clave que al ser escritas por el cliente silenciarán al bot para que un agente tome el chat manualmente.</small>
                      </div>

                      {/* Contact lists behaviors */}
                      <div className="form-group flex flex-col justify-between">
                        <div className="form-group mb-3">
                          <label className="checkbox-label-item">
                            <input
                              type="checkbox"
                              checked={configForm.respond_saved_contacts}
                              onChange={(e) => setConfigForm(prev => ({ ...prev, respond_saved_contacts: e.target.checked }))}
                            />
                            <span>Responder a contactos guardados en la agenda</span>
                          </label>
                        </div>

                        <div className="form-group">
                          <label>Acción para contactos no guardados (Desconocidos)</label>
                          <select
                            value={configForm.unsaved_contacts_action}
                            onChange={(e) => setConfigForm(prev => ({ ...prev, unsaved_contacts_action: e.target.value }))}
                          >
                            <option value="respond">Responder con la IA normalmente</option>
                            <option value="ignore">Ignorar / No responder (mantener en silencio)</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="form-group mb-4">
                      <label>Mensaje de Fallback (Error de Respuesta)</label>
                      <input
                        type="text"
                        placeholder="ej: Lo siento, no he podido procesar tu solicitud. Por favor intenta más tarde."
                        value={configForm.fallback_message}
                        onChange={(e) => setConfigForm(prev => ({ ...prev, fallback_message: e.target.value }))}
                        required
                      />
                      <small>Mensaje automático que se enviará en caso de que ocurra una falla con la API del proveedor de IA.</small>
                    </div>

                    <div className="flex justify-end gap-3 mt-4 border-t border-glass pt-3">
                      <button type="submit" className="btn-primary" disabled={savingConfig}>
                        {savingConfig ? <><Loader2 size={16} className="spin mr-2" /> Guardando…</> : <><Save size={16} className="mr-2" /> Guardar Configuración</>}
                      </button>
                    </div>
                  </>
                )}
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
