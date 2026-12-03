import { useEffect, useState, useCallback } from 'react'
import { supabase } from './supabase'
import { useAuth } from '../contexts/useAuthContext'
import { Sparkles, Plug, Bot, Smartphone } from 'lucide-react'

export const TOUR_NAME = 'zonawa-onboarding'

export const ONBOARDING_STEPS = [
  {
    tour: TOUR_NAME,
    steps: [
      {
        icon: <Sparkles size={18} className="text-primary" />,
        title: 'Bienvenido a ZonaWa',
        content:
          'Antes de conectar tu teléfono de WhatsApp, necesitas una configuración mínima de 2 pasos: agregar tu API Key de IA y crear un Agente. Te guiamos en menos de 2 minutos.',
        selector: '#nav-dashboard',
        side: 'right',
        showControls: true,
        showSkip: true,
        nextRoute: '/connections',
      },
      {
        icon: <Plug size={18} className="text-primary" />,
        title: 'Paso 1: Conexión de IA (BYOK)',
        content:
          'Sin una clave de proveedor (OpenAI, Google Gemini, Anthropic o Groq) el bot no puede generar respuestas. Aquí conectas tu API Key de forma cifrada.',
        selector: '#btn-add-connection',
        side: 'bottom',
        showControls: true,
        showSkip: true,
        prevRoute: '/dashboard',
        nextRoute: '/agents',
      },
      {
        icon: <Bot size={18} className="text-primary" />,
        title: 'Paso 2: Crea tu Agente de IA',
        content:
          'Define la personalidad de tu asistente: prompt de sistema, modelo, temperatura y reglas de respuesta antes de vincularlo a un número.',
        selector: '#nav-agents',
        side: 'right',
        showControls: true,
        showSkip: true,
        prevRoute: '/connections',
        nextRoute: '/numbers',
      },
      {
        icon: <Smartphone size={18} className="text-primary" />,
        title: 'Paso 3: Conecta tu WhatsApp por QR',
        content:
          'Con tu conexión y agente listos, ya puedes crear tu instancia, escanear el código QR y activar tu bot de WhatsApp en tiempo real.',
        selector: '#nav-numbers',
        side: 'right',
        showControls: true,
        showSkip: true,
        prevRoute: '/agents',
      },
    ],
  },
]

export function useOnboardingStatus() {
  const { user } = useAuth()
  const [status, setStatus] = useState({
    loading: true,
    hasConnection: false,
    hasAgent: false,
    hasNumber: false,
    completedCount: 0,
  })

  const refresh = useCallback(async () => {
    if (!user) return
    try {
      const [connRes, agentRes, numRes] = await Promise.all([
        supabase.from('ai_connections').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_active', true),
        supabase.from('agents').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('whatsapp_numbers').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
      ])

      const hasConnection = (connRes.count || 0) > 0
      const hasAgent = (agentRes.count || 0) > 0
      const hasNumber = (numRes.count || 0) > 0
      const completedCount = [hasConnection, hasAgent, hasNumber].filter(Boolean).length

      setStatus({
        loading: false,
        hasConnection,
        hasAgent,
        hasNumber,
        completedCount,
      })
    } catch {
      setStatus(prev => ({ ...prev, loading: false }))
    }
  }, [user])

  useEffect(() => {
    const timer = setTimeout(() => { refresh() }, 0)
    return () => clearTimeout(timer)
  }, [refresh])

  return { ...status, refresh }
}
