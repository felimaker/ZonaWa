import { Link } from 'react-router-dom'
import { Bot, ArrowLeft, Shield, FileText } from 'lucide-react'

const CONTENT = {
  terms: {
    title: 'Términos de Servicio',
    icon: FileText,
    updated: 'Última actualización: Julio 2026',
    sections: [
      {
        heading: '1. Descripción del Servicio',
        body: 'ZonaWa proporciona una plataforma de automatización y orquestación de mensajería para WhatsApp mediante integraciones de terceros e Inteligencia Artificial (modelo BYOK: el usuario aporta sus propias claves de API).'
      },
      {
        heading: '2. Uso Aceptable y Responsabilidad',
        body: 'Eres responsable del contenido enviado a través de tus líneas conectadas, del cumplimiento de las políticas de WhatsApp/Meta y de la normativa de protección de datos aplicable a tus clientes.'
      },
      {
        heading: '3. Límites del Servicio Beta',
        body: 'Durante la fase MVP/Beta, el servicio se ofrece con límites de instancias y bots activos por cuenta para garantizar la estabilidad de la infraestructura. ZonaWa puede ajustar cuotas o suspender cuentas que realicen spam o abuso.'
      },
      {
        heading: '4. Disponibilidad',
        body: 'Realizamos esfuerzos razonables para mantener la disponibilidad continua, sin garantizar disponibilidad ininterrumpida ante fallos de proveedores externos (Evolution API, Supabase o proveedores de LLM).'
      }
    ]
  },
  privacy: {
    title: 'Política de Privacidad',
    icon: Shield,
    updated: 'Última actualización: Julio 2026',
    sections: [
      {
        heading: '1. Datos que Recopilamos',
        body: 'Recopilamos tu correo electrónico, nombre, datos de perfil opcionales, configuraciones de agentes, registros de uso de tokens e historial de conversaciones procesadas por tus líneas conectadas.'
      },
      {
        heading: '2. Protección de Credenciales',
        body: 'Las API Keys de tus proveedores de Inteligencia Artificial se almacenan cifradas en base de datos mediante cifrado simétrico y solo se descifran en memoria del servidor al procesar mensajes.'
      },
      {
        heading: '3. Autenticación con Google',
        body: 'Si inicias sesión con Google OAuth, únicamente utilizamos tu correo y nombre para crear y autenticar tu cuenta en ZonaWa.'
      },
      {
        heading: '4. Eliminación y Contacto',
        body: 'Puedes desconectar tus líneas y eliminar tus credenciales o cuenta en cualquier momento desde la plataforma o escribiendo a soporte.'
      }
    ]
  }
}

export default function LegalPage({ type = 'terms' }) {
  const doc = CONTENT[type] || CONTENT.terms
  const Icon = doc.icon

  return (
    <div className="auth-page" style={{ alignItems: 'flex-start', paddingTop: '48px', paddingBottom: '48px' }}>
      <div className="auth-glow" />
      <div className="glass-card" style={{ maxWidth: '760px', width: '100%', padding: '32px', position: 'relative', zIndex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
          <Link to="/" className="btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
            <ArrowLeft size={16} /> Volver al inicio
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-2)', fontSize: '0.85rem' }}>
            <Bot size={18} /> ZonaWa
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
          <Icon size={24} style={{ color: 'var(--primary)' }} />
          <h1 style={{ margin: 0, fontSize: '1.6rem' }}>{doc.title}</h1>
        </div>
        <p style={{ color: 'var(--text-3)', fontSize: '0.85rem', marginBottom: '28px' }}>{doc.updated}</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {doc.sections.map((sec) => (
            <section key={sec.heading}>
              <h2 style={{ fontSize: '1.05rem', marginBottom: '6px', color: 'var(--text-1)' }}>{sec.heading}</h2>
              <p style={{ color: 'var(--text-2)', lineHeight: 1.65, margin: 0 }}>{sec.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
