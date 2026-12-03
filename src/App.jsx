import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { NextStepProvider, NextStepReact } from 'nextstepjs'
import { useReactRouterAdapter } from 'nextstepjs/adapters/react-router'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './components/Toast'
import { ZonaWaTourCard } from './components/OnboardingTour'
import { ONBOARDING_STEPS } from './lib/onboardingConfig'
import PrivateRoute from './components/PrivateRoute'
import Layout from './components/Layout'

const AuthForm = lazy(() => import('./features/auth/AuthForm'))
const LandingPage = lazy(() => import('./features/landing/LandingPage'))
const LegalPage = lazy(() => import('./features/legal/LegalPage'))
const Dashboard = lazy(() => import('./features/dashboard/Dashboard'))
const Numbers = lazy(() => import('./features/numbers/Numbers'))
const Connections = lazy(() => import('./features/connections/Connections'))
const GeneralSettings = lazy(() => import('./features/settings/GeneralSettings'))
const CrmIntegration = lazy(() => import('./features/settings/CrmIntegration'))
const Chats = lazy(() => import('./features/chats/Chats'))
const Profile = lazy(() => import('./features/profile/Profile'))
const Agents = lazy(() => import('./features/agents/Agents'))
const Consumption = lazy(() => import('./features/consumption/Consumption'))
const Help = lazy(() => import('./features/help/Help'))
const Billing = lazy(() => import('./features/billing/Billing'))
const Master = lazy(() => import('./features/admin/Master'))

function PageFallback() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#070b14', color: '#94a3b8' }}>
      Cargando…
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <NextStepProvider>
        <NextStepReact
          navigationAdapter={useReactRouterAdapter}
          steps={ONBOARDING_STEPS}
          cardComponent={ZonaWaTourCard}
          shadowRgb="2, 6, 23"
          shadowOpacity="0.72"
        >
          <AuthProvider>
            <ToastProvider>
              <Suspense fallback={<PageFallback />}>
                <Routes>
                  <Route path="/auth" element={<AuthForm />} />
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/terms" element={<LegalPage type="terms" />} />
                  <Route path="/privacy" element={<LegalPage type="privacy" />} />
                  <Route path="/dashboard" element={
                    <PrivateRoute>
                      <Layout><Dashboard /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/numbers" element={
                    <PrivateRoute>
                      <Layout><Numbers /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/connections" element={
                    <PrivateRoute>
                      <Layout><Connections /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/agents" element={
                    <PrivateRoute>
                      <Layout><Agents /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/settings" element={
                    <PrivateRoute>
                      <Layout><GeneralSettings /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/settings/crm" element={
                    <PrivateRoute>
                      <Layout><CrmIntegration /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/chats" element={
                    <PrivateRoute>
                      <Layout><Chats /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/consumption" element={
                    <PrivateRoute>
                      <Layout><Consumption /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/help" element={
                    <PrivateRoute>
                      <Layout><Help /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/profile" element={
                    <PrivateRoute>
                      <Layout><Profile /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/billing" element={
                    <PrivateRoute>
                      <Layout><Billing /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/master" element={
                    <PrivateRoute>
                      <Layout><Master /></Layout>
                    </PrivateRoute>
                  } />
                  <Route path="/admin" element={<Navigate to="/master" replace />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </ToastProvider>
          </AuthProvider>
        </NextStepReact>
      </NextStepProvider>
    </BrowserRouter>
  )
}
