import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/useAuthContext'
import { supabase } from '../lib/supabase'
import { isSuperadminUser } from '../lib/plans'

export default function PrivateRoute({ children }) {
  const { user, profile, loading, signOut } = useAuth()
  const [maintenance, setMaintenance] = useState(false)

  useEffect(() => {
    if (!user) return
    supabase
      .rpc('get_public_app_settings')
      .maybeSingle()
      .then(({ data }) => {
        if (data) setMaintenance(Boolean(data.maintenance_mode))
      })
  }, [user])

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner" />
        <span>Cargando ZonaWa…</span>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/auth" replace />
  }

  const isSuper = isSuperadminUser(user, profile)

  if (profile?.is_suspended && !isSuper) {
    return (
      <div className="loading-screen" style={{ flexDirection: 'column', gap: '12px', textAlign: 'center', padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem', color: '#f87171' }}>Cuenta Suspendida</h2>
        <p style={{ maxWidth: '420px', color: '#94a3b8' }}>
          Tu acceso a ZonaWa ha sido suspendido temporalmente. Por favor contacta a soporte para más información.
        </p>
        <button type="button" className="btn-danger-outline" onClick={signOut}>
          Cerrar Sesión
        </button>
      </div>
    )
  }

  if (maintenance && !isSuper) {
    return (
      <div className="loading-screen" style={{ flexDirection: 'column', gap: '12px', textAlign: 'center', padding: '24px' }}>
        <h2 style={{ fontSize: '1.25rem' }}>Mantenimiento Programado</h2>
        <p style={{ maxWidth: '420px', color: '#94a3b8' }}>
          ZonaWa se encuentra en mantenimiento breve para mejorar el servicio. Intenta nuevamente en unos minutos.
        </p>
        <button type="button" className="btn-outline" onClick={signOut}>
          Cerrar Sesión
        </button>
      </div>
    )
  }

  return children
}
