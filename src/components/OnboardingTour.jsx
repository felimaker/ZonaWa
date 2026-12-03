import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useNextStep } from 'nextstepjs'
import { useAuth } from '../contexts/useAuthContext'
import { TOUR_NAME, useOnboardingStatus } from '../lib/onboardingConfig'
import { CheckCircle2, ArrowRight, ArrowLeft, X, Compass } from 'lucide-react'

export function ZonaWaTourCard({
  step,
  currentStep,
  totalSteps,
  nextStep,
  prevStep,
  skipTour,
  arrow,
}) {
  const progress = Math.round(((currentStep + 1) / totalSteps) * 100)
  const isLast = currentStep + 1 === totalSteps

  return (
    <div className="tour-card glass-card" role="dialog" aria-label={step.title}>
      <div className="tour-card-progress">
        <div className="tour-card-progress-bar" style={{ width: `${progress}%` }} />
      </div>

      <div className="tour-card-header">
        <div className="tour-card-title-row">
          <div className="tour-card-icon">{step.icon}</div>
          <div>
            <span className="tour-card-step-badge font-mono">
              Paso {currentStep + 1} / {totalSteps}
            </span>
            <h3 className="tour-card-title">{step.title}</h3>
          </div>
        </div>
        {step.showSkip && (
          <button
            type="button"
            className="tour-close-btn"
            onClick={skipTour}
            aria-label="Omitir guía"
            title="Omitir guía"
          >
            <X size={15} />
          </button>
        )}
      </div>

      <p className="tour-card-content">{step.content}</p>

      <div className="tour-card-footer">
        {step.showSkip ? (
          <button type="button" className="tour-skip-btn" onClick={skipTour}>
            Omitir
          </button>
        ) : <span />}

        <div className="tour-card-actions">
          {currentStep > 0 && (
            <button type="button" className="btn-secondary btn-xs" onClick={prevStep}>
              <ArrowLeft size={13} /> Atrás
            </button>
          )}
          {step.showControls && (
            <button type="button" className="btn-primary btn-xs" onClick={nextStep}>
              {isLast ? (
                <>Finalizar <CheckCircle2 size={13} /></>
              ) : (
                <>Siguiente <ArrowRight size={13} /></>
              )}
            </button>
          )}
        </div>
      </div>

      {arrow}
    </div>
  )
}

export function OnboardingTourTrigger({ collapsed }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const { startNextStep, isNextStepVisible } = useNextStep()
  const { loading, hasConnection, hasAgent, hasNumber, completedCount } = useOnboardingStatus()

  useEffect(() => {
    if (!user || loading || isNextStepVisible) return
    const needsSetup = !hasConnection || !hasAgent || !hasNumber
    if (!needsSetup) return

    const storageKey = `zonawa_tour_seen_${user.id}`
    if (localStorage.getItem(storageKey)) return

    if (['/dashboard', '/numbers', '/connections', '/agents'].includes(pathname)) {
      localStorage.setItem(storageKey, '1')
      const timer = setTimeout(() => {
        startNextStep(TOUR_NAME)
      }, 650)
      return () => clearTimeout(timer)
    }
  }, [user, loading, hasConnection, hasAgent, hasNumber, isNextStepVisible, pathname, startNextStep])

  function handleStartTour() {
    if (user) {
      localStorage.setItem(`zonawa_tour_seen_${user.id}`, '1')
    }
    startNextStep(TOUR_NAME)
  }

  return (
    <button
      type="button"
      className="nav-item tour-trigger-btn"
      onClick={handleStartTour}
      title="Guía de configuración inicial"
    >
      <Compass size={19} className="text-primary" />
      {!collapsed && (
        <span className="tour-trigger-label">
          <span>Guía inicial</span>
          <span className="tour-progress-pill font-mono">{completedCount}/3</span>
        </span>
      )}
    </button>
  )
}
