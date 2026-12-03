import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../contexts/useAuthContext'
import {
  Bot, ArrowRight, Zap, ShieldCheck, MessageSquare, BarChart3,
  Plug, Users, ChevronDown, CheckCircle2, Globe, Sparkles
} from 'lucide-react'

const FEATURES = [
  {
    icon: Zap,
    title: 'Webhook Asíncrono (< 200ms)',
    desc: 'Responde al instante a Evolution API y procesa la IA en segundo plano para evitar reintentos duplicados.'
  },
  {
    icon: Plug,
    title: 'Orquestación Multi-IA (BYOK)',
    desc: 'Conecta tus propias claves de OpenAI, Anthropic Claude, Google Gemini o Groq y asigna un modelo por número.'
  },
  {
    icon: Users,
    title: 'Handoff Humano Inteligente',
    desc: 'Pausa el bot automáticamente cuando un asesor responde desde su celular o por palabras clave del cliente.'
  },
  {
    icon: BarChart3,
    title: 'Consumo y Costos en Vivo',
    desc: 'Monitorea tokens de entrada/salida, gasto estimado en USD y trazabilidad de cada prompt en tiempo real.'
  },
  {
    icon: ShieldCheck,
    title: 'Aislamiento Multi-Tenant RLS',
    desc: 'Políticas Row Level Security en PostgreSQL y cifrado simétrico de API Keys en reposo.'
  },
  {
    icon: Globe,
    title: 'CRM Link & Webhooks HMAC',
    desc: 'Integra tu CRM mediante API REST autenticada y webhooks firmados con SHA-256.'
  }
]

const STEPS = [
  {
    num: '01',
    title: 'Conecta tu proveedor de IA',
    desc: 'Registra tu API Key de OpenAI, Gemini, Claude o Groq en Conexiones IA de forma cifrada.'
  },
  {
    num: '02',
    title: 'Vincula tu WhatsApp por QR',
    desc: 'Crea tu instancia en Números, escanea el código QR y el webhook queda configurado automáticamente.'
  },
  {
    num: '03',
    title: 'Asigna un Agente y activa el Bot',
    desc: 'Define el prompt de sistema, temperatura, reglas de respuesta y disparadores de atención humana.'
  }
]

const FAQS = [
  {
    q: '¿Necesito pagar tokens de IA a ZonaWa?',
    a: 'No. ZonaWa funciona bajo modelo BYOK (Bring Your Own Key): conectas tu propia API Key de OpenAI, Google Gemini, Anthropic o Groq y pagas directo a tu proveedor.'
  },
  {
    q: '¿Qué pasa si un humano responde desde el teléfono?',
    a: 'El sistema detecta automáticamente los mensajes manuales salientes y puede pausar el bot en esa conversación para no interrumpir al asesor.'
  },
  {
    q: '¿Puedo conectar varios números con distintos agentes?',
    a: 'Sí. Cada línea conectada puede tener su propio agente, modelo de IA, reglas de comportamiento y disparadores independientes.'
  }
]

const CHAT_SCENARIOS = [
  {
    customer: 'Hola, ¿tienen disponibilidad para hoy?',
    bot: '¡Hola! Sí, tenemos cupos hoy a las 3:00 PM y 5:30 PM. ¿Cuál prefieres?',
    agent: 'Agente Ventas · gpt-4o-mini',
    latency: '142 ms',
    mode: 'BOT'
  },
  {
    customer: 'A las 3:00 PM me queda perfecto.',
    bot: 'Listo, tu cita quedó agendada para hoy 3:00 PM. Te enviaremos recordatorio.',
    agent: 'Agente Ventas · gpt-4o-mini',
    latency: '165 ms',
    mode: 'BOT'
  },
  {
    customer: '¿Puedo hablar con un asesor para factura?',
    bot: 'Claro, estoy transfiriendo tu chat a un asesor humano en este momento.',
    agent: 'Handoff Inteligente · Pausa Automática',
    latency: '98 ms',
    mode: 'HUMAN'
  }
]

export default function LandingPage() {
  const { user, loading } = useAuth()
  const [openFaq, setOpenFaq] = useState(0)
  const [scrollPct, setScrollPct] = useState(0)
  const [scenarioIdx, setScenarioIdx] = useState(0)
  const [chatPhase, setChatPhase] = useState('reply') // 'incoming' | 'typing' | 'reply'

  useEffect(() => {
    const elements = document.querySelectorAll('.landing-reveal')
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' }
    )
    elements.forEach((el) => observer.observe(el))

    const onScroll = () => {
      const doc = document.documentElement
      const max = doc.scrollHeight - doc.clientHeight
      setScrollPct(max > 0 ? Math.min(100, Math.round((window.scrollY / max) * 100)) : 0)
    }
    window.addEventListener('scroll', onScroll, { passive: true })

    // Ciclo animado continuo del chat en el header principal
    let t1 = null
    let t2 = null
    const runCycle = () => {
      setChatPhase('incoming')
      t1 = setTimeout(() => setChatPhase('typing'), 900)
      t2 = setTimeout(() => setChatPhase('reply'), 2100)
    }
    const interval = setInterval(() => {
      setScenarioIdx((prev) => (prev + 1) % CHAT_SCENARIOS.length)
      runCycle()
    }, 5200)

    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
      clearInterval(interval)
      if (t1) clearTimeout(t1)
      if (t2) clearTimeout(t2)
    }
  }, [])

  const activeChat = CHAT_SCENARIOS[scenarioIdx]

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <span>Cargando ZonaWa…</span>
      </div>
    )
  }

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  return (
    <div className="landing-page">
      {/* Orbes y grilla animada de fondo exclusivos de la Landing */}
      <div className="landing-bg-fx" aria-hidden="true">
        <div className="landing-grid-bg" />
        <div className="landing-orb landing-orb-1" />
        <div className="landing-orb landing-orb-2" />
      </div>

      {/* Navbar unificada con barra de progreso */}
      <header className="landing-nav">
        <div className="landing-scroll-progress" style={{ width: `${scrollPct}%` }} />
        <div className="landing-container landing-nav-inner">
          <Link to="/" className="brand">
            <div className="brand-icon"><Bot size={20} /></div>
            <span className="brand-name">ZonaWa</span>
          </Link>

          <nav className="landing-links" aria-label="Secciones">
            <a href="#caracteristicas" className="landing-link">Características</a>
            <a href="#como-funciona" className="landing-link">Cómo funciona</a>
            <a href="#faq" className="landing-link">FAQ</a>
          </nav>

          <div className="landing-nav-actions">
            <span className="landing-nav-live-pill">
              <span className="landing-live-dot" /> Chat IA Activo
            </span>
            <Link to="/auth" className="btn-secondary btn-sm">Iniciar sesión</Link>
            <Link to="/auth?mode=signup" className="btn-primary btn-sm landing-cta-btn">
              Crear cuenta <ArrowRight size={15} className="landing-arrow-icon" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="landing-hero">
          <div className="landing-container landing-hero-grid">
            <div className="landing-hero-copy">
              <span className="status-badge connected landing-hero-enter landing-d1">
                <Sparkles size={13} /> Plataforma SaaS Multi-IA para WhatsApp
              </span>
              <h1 className="landing-h1 landing-hero-enter landing-d2">
                Automatiza tu WhatsApp con agentes de IA bajo control total
              </h1>
              <p className="landing-lead landing-hero-enter landing-d3">
                Conecta tus números por QR, orquesta OpenAI, Claude, Gemini o Groq con tus propias
                claves y controla costos, chats y handoff humano desde un solo dashboard.
              </p>
              <div className="landing-hero-cta landing-hero-enter landing-d4">
                <Link to="/auth?mode=signup" className="btn-primary landing-cta-btn">
                  Comenzar ahora <ArrowRight size={16} className="landing-arrow-icon" />
                </Link>
                <a href="#como-funciona" className="btn-outline">
                  Ver arquitectura
                </a>
              </div>
              <div className="landing-trust-row landing-hero-enter landing-d5">
                <span><CheckCircle2 size={15} className="text-primary" /> Sin código</span>
                <span><CheckCircle2 size={15} className="text-primary" /> Cifrado en reposo</span>
                <span><CheckCircle2 size={15} className="text-primary" /> Tiempo real</span>
              </div>
            </div>

            {/* Preview estilo Dashboard ZonaWa con ciclo de chat animado en vivo */}
            <div className="landing-preview-stage landing-hero-enter landing-d3">
              <div className="landing-hero-pulse-ring" aria-hidden="true" />
              <div className="glass-card landing-preview-card">
                <div className="card-header">
                  <h2><MessageSquare size={18} className="text-primary" /> Orquestador en Vivo</h2>
                  <span className={`status-badge ${activeChat.mode === 'HUMAN' ? 'info' : 'connected'}`}>
                    <span className="landing-live-dot" /> {activeChat.mode === 'HUMAN' ? 'HANDOFF HUMANO' : 'CONNECTED'}
                  </span>
                </div>
                <div className="landing-preview-metrics">
                  <div className="landing-mini-stat">
                    <span className="metric-label">Latencia Webhook</span>
                    <span className="landing-mini-val landing-val-pulse">{activeChat.latency}</span>
                  </div>
                  <div className="landing-mini-stat">
                    <span className="metric-label">Estado del Flujo</span>
                    <span className="landing-mini-val">
                      {chatPhase === 'typing' ? 'IA escribiendo…' : activeChat.mode === 'HUMAN' ? 'Asesor' : 'Bot Activo'}
                    </span>
                  </div>
                </div>
                <div className="landing-preview-chat" key={scenarioIdx}>
                  <div className="msg-bubble landing-chat-in">
                    <div className="msg-icon">Cliente · WhatsApp</div>
                    <div className="msg-content">{activeChat.customer}</div>
                    <div className="msg-time">Ahora · ✓✓</div>
                  </div>
                  {chatPhase === 'typing' && (
                    <div className="landing-typing-live" aria-hidden="true">
                      <span /><span /><span />
                    </div>
                  )}
                  {chatPhase === 'reply' && (
                    <div className="msg-bubble bot landing-chat-in">
                      <div className="msg-icon"><Bot size={13} /> {activeChat.agent}</div>
                      <div className="msg-content">{activeChat.bot}</div>
                      <div className="msg-time">Entregado · ✓✓</div>
                    </div>
                  )}
                </div>
                <div className="landing-scenario-dots" aria-hidden="true">
                  {CHAT_SCENARIOS.map((_, i) => (
                    <span key={i} className={`landing-scenario-dot ${i === scenarioIdx ? 'active' : ''}`} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="caracteristicas" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head landing-reveal">
              <h2 className="landing-h2">Diseñado para operación real en producción</h2>
              <p className="page-subtitle">
                Cada módulo comparte la misma arquitectura segura, responsiva y en tiempo real.
              </p>
            </div>
            <div className="landing-features-grid">
              {FEATURES.map(({ icon: Icon, title, desc }, idx) => (
                <article
                  key={title}
                  className="glass-card landing-feature-card landing-reveal"
                  style={{ '--stagger': idx }}
                >
                  <div className="metric-icon-wrap color-primary landing-feature-icon">
                    <Icon size={18} />
                  </div>
                  <h3>{title}</h3>
                  <p className="card-description">{desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="como-funciona" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head landing-reveal">
              <h2 className="landing-h2">En marcha en 3 pasos</h2>
              <p className="page-subtitle">De cero a tu primer agente respondiendo en minutos.</p>
            </div>
            <div className="landing-steps-grid">
              {STEPS.map((step, idx) => (
                <div
                  key={step.num}
                  className="glass-card landing-step-card landing-reveal"
                  style={{ '--stagger': idx }}
                >
                  <span className="landing-step-num font-mono">{step.num}</span>
                  <h3>{step.title}</h3>
                  <p className="card-description">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="landing-section">
          <div className="landing-container landing-faq-wrap">
            <div className="landing-section-head landing-reveal">
              <h2 className="landing-h2">Preguntas frecuentes</h2>
            </div>
            <div className="help-accordions">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx
                return (
                  <div
                    key={item.q}
                    className={`help-accordion-item landing-reveal ${isOpen ? 'open' : ''}`}
                    style={{ '--stagger': idx }}
                  >
                    <button
                      type="button"
                      className="help-accordion-header"
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span className="help-accordion-title">{item.q}</span>
                      <ChevronDown size={18} className="help-accordion-chevron" />
                    </button>
                    {isOpen && (
                      <div className="help-accordion-content landing-faq-answer">
                        <p className="help-step-text mt-3">{item.a}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div className="brand">
            <div className="brand-icon"><Bot size={16} /></div>
            <span className="brand-name">ZonaWa</span>
          </div>
          <div className="landing-footer-links">
            <Link to="/terms" className="landing-link">Términos</Link>
            <Link to="/privacy" className="landing-link">Privacidad</Link>
            <Link to="/auth" className="landing-link">Acceso</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
