import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/useAuthContext'
import { OnboardingTourTrigger } from './OnboardingTour'
import { getPlanInfo, getTrialOrPlanStatus, isSuperadminUser } from '../lib/plans'
import {
  LayoutDashboard, Smartphone, Plug, Settings, User,
  MessageSquare, LogOut, Bot, ChevronLeft, ChevronRight,
  BarChart3, HelpCircle, Globe, Menu, X, CreditCard, ShieldCheck
} from 'lucide-react'

const NAV_ITEMS = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/numbers', icon: Smartphone, label: 'Números' },
  { to: '/connections', icon: Plug, label: 'Conexiones IA' },
  { to: '/agents', icon: Bot, label: 'Agentes' },
  { to: '/chats', icon: MessageSquare, label: 'Chats' },
  { to: '/consumption', icon: BarChart3, label: 'Consumo' },
  { to: '/settings/crm', icon: Globe, label: 'CRM Link' },
  { to: '/billing', icon: CreditCard, label: 'Planes' },
  { to: '/help', icon: HelpCircle, label: 'Ayuda' },
  { to: '/settings', icon: Settings, label: 'Configuración' },
  { to: '/profile', icon: User, label: 'Perfil' },
]

export default function Layout({ children }) {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const isSuperadmin = isSuperadminUser(user, profile)
  const planInfo = getPlanInfo(profile?.plan)
  const trialStatus = getTrialOrPlanStatus(profile)
  const navItems = isSuperadmin
    ? [...NAV_ITEMS, { to: '/master', icon: ShieldCheck, label: 'Master' }]
    : NAV_ITEMS

  async function handleSignOut() {
    setMobileOpen(false)
    await signOut()
    navigate('/auth')
  }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'mobile-drawer-open' : ''}`}>
      {/* Header móvil compacto con menú hamburguesa */}
      <header className="mobile-topbar">
        <div className="brand">
          <div className="brand-icon"><Bot size={18} /></div>
          <span className="brand-name">ZonaWa</span>
        </div>
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={() => setMobileOpen(prev => !prev)}
          aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
        >
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      )}

      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand">
            <div className="brand-icon"><Bot size={20} /></div>
            {!collapsed && <span className="brand-name">ZonaWa</span>}
          </div>
          <button
            type="button"
            className="collapse-btn"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expandir barra lateral' : 'Colapsar barra lateral'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Navegación principal">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              id={`nav-${to.slice(1).replace(/\//g, '-')}`}
              to={to}
              end={to === '/dashboard'}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={19} />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <OnboardingTourTrigger collapsed={collapsed} />
          {!collapsed && profile && (
            <div className="user-info">
              <div className="user-avatar">
                {(profile.first_name?.[0] || 'U').toUpperCase()}
              </div>
              <div className="user-meta">
                <p className="user-name">{profile.first_name} {profile.last_name}</p>
                <p className="user-plan">
                  {isSuperadmin
                    ? 'Master'
                    : trialStatus.isFree
                    ? `${planInfo.name} (${trialStatus.daysRemaining}d)`
                    : planInfo.name}
                </p>
              </div>
            </div>
          )}
          <button type="button" className="nav-item signout-btn" onClick={handleSignOut}>
            <LogOut size={19} />
            {!collapsed && <span>Salir</span>}
          </button>
        </div>
      </aside>

      <main className="main-content">
        {children}
      </main>
    </div>
  )
}
