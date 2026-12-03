import { Save, Loader2, Settings, CreditCard } from 'lucide-react'

export default function MasterConfigTab({
  tab, // 'plans' | 'packages' | 'settings'
  plans,
  setPlans,
  packages,
  setPackages,
  settings,
  setSettings,
  busyId,
  savingSettings,
  onSavePlan,
  onSavePackage,
  onSaveSettings,
}) {
  if (tab === 'plans') {
    return (
      <div className="numbers-grid">
        {plans.map((plan) => (
          <div key={plan.id} className="glass-card">
            <div className="card-header">
              <h3>{plan.name} <span className="text-xs font-mono">({plan.id})</span></h3>
              <span className={`status-badge ${plan.is_active ? 'connected' : 'error'}`}>
                {plan.is_active ? 'Activo' : 'Oculto'}
              </span>
            </div>

            <div className="form-group">
              <label>Nombre visible</label>
              <input
                type="text"
                value={plan.name}
                onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, name: e.target.value } : p))}
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Precio COP</label>
                <input
                  type="number"
                  value={plan.price_cop}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, price_cop: e.target.value } : p))}
                />
              </div>
              <div className="form-group">
                <label>Precio Square (USD cents)</label>
                <input
                  type="number"
                  value={plan.price_usd_cents}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, price_usd_cents: e.target.value } : p))}
                />
                <small>${(Number(plan.price_usd_cents || 0) / 100).toFixed(2)} USD</small>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>WaCoins incluidos</label>
                <input
                  type="number"
                  value={plan.included_wacoins}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, included_wacoins: e.target.value } : p))}
                />
              </div>
              <div className="form-group">
                <label>Vigencia (días)</label>
                <input
                  type="number"
                  value={plan.duration_days}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, duration_days: e.target.value } : p))}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Máx. Números</label>
                <input
                  type="number"
                  min="1"
                  value={plan.max_numbers}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, max_numbers: e.target.value } : p))}
                />
              </div>
              <div className="form-group">
                <label>Máx. Bots Activos</label>
                <input
                  type="number"
                  min="1"
                  value={plan.max_bots}
                  onChange={(e) => setPlans(plans.map((p) => p.id === plan.id ? { ...p, max_bots: e.target.value } : p))}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn-primary btn-block"
              disabled={busyId === plan.id}
              onClick={() => onSavePlan(plan)}
            >
              {busyId === plan.id ? <><Loader2 size={15} className="spin" /> Guardando…</> : <><Save size={15} /> Guardar Plan</>}
            </button>
          </div>
        ))}
      </div>
    )
  }

  if (tab === 'packages') {
    return (
      <div className="numbers-grid">
        {packages.map((pack) => (
          <div key={pack.id} className="glass-card">
            <div className="card-header">
              <h3>{pack.name}</h3>
              <span className="status-badge info font-mono">{Number(pack.wacoins) + Number(pack.bonus_wacoins || 0)} WC</span>
            </div>

            <div className="form-group">
              <label>Nombre del paquete</label>
              <input
                type="text"
                value={pack.name}
                onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, name: e.target.value } : pk))}
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>WaCoins base</label>
                <input
                  type="number"
                  value={pack.wacoins}
                  onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, wacoins: e.target.value } : pk))}
                />
              </div>
              <div className="form-group">
                <label>Bono extra</label>
                <input
                  type="number"
                  value={pack.bonus_wacoins}
                  onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, bonus_wacoins: e.target.value } : pk))}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Precio COP</label>
                <input
                  type="number"
                  value={pack.price_cop}
                  onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, price_cop: e.target.value } : pk))}
                />
              </div>
              <div className="form-group">
                <label>Precio Square (USD cents)</label>
                <input
                  type="number"
                  value={pack.price_usd_cents}
                  onChange={(e) => setPackages(packages.map((pk) => pk.id === pack.id ? { ...pk, price_usd_cents: e.target.value } : pk))}
                />
                <small>${(Number(pack.price_usd_cents || 0) / 100).toFixed(2)} USD</small>
              </div>
            </div>

            <button
              type="button"
              className="btn-primary btn-block"
              disabled={busyId === pack.id}
              onClick={() => onSavePackage(pack)}
            >
              {busyId === pack.id ? <><Loader2 size={15} className="spin" /> Guardando…</> : <><Save size={15} /> Guardar Paquete</>}
            </button>
          </div>
        ))}
      </div>
    )
  }

  return (
    <form onSubmit={onSaveSettings} className="glass-card settings-form">
      <h2 className="section-title"><Settings size={18} /> Auth, Consumo de Créditos y Square</h2>

      <div className="toggle-row">
        <div className="toggle-info">
          <div className="toggle-title">Inicio de sesión con Google OAuth</div>
          <div className="toggle-description">
            Controla si aparece el botón de Google en el login (desactivado por defecto).
          </div>
        </div>
        <button
          type="button"
          className={`toggle-switch ${settings.google_auth_enabled ? 'on' : ''}`}
          onClick={() => setSettings({ ...settings, google_auth_enabled: !settings.google_auth_enabled })}
        >
          <span className="toggle-knob" />
        </button>
      </div>

      <div className="toggle-row">
        <div className="toggle-info">
          <div className="toggle-title">Registro público habilitado</div>
          <div className="toggle-description">
            Permite o bloquea nuevos registros de usuarios en ZonaWa.
          </div>
        </div>
        <button
          type="button"
          className={`toggle-switch ${settings.registration_enabled ? 'on' : ''}`}
          onClick={() => setSettings({ ...settings, registration_enabled: !settings.registration_enabled })}
        >
          <span className="toggle-knob" />
        </button>
      </div>

      <div className="toggle-row">
        <div className="toggle-info">
          <div className="toggle-title">Exigir saldo WaCoins para responder</div>
          <div className="toggle-description">
            Si está activo, cada respuesta IA descuenta créditos y el bot se detiene al llegar a 0 WaCoins.
          </div>
        </div>
        <button
          type="button"
          className={`toggle-switch ${settings.require_wacoins_for_bot ? 'on' : ''}`}
          onClick={() => setSettings({ ...settings, require_wacoins_for_bot: !settings.require_wacoins_for_bot })}
        >
          <span className="toggle-knob" />
        </button>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>WaCoins por cada respuesta del bot</label>
          <input
            type="number"
            min="0"
            value={settings.wacoin_cost_per_message}
            onChange={(e) => setSettings({ ...settings, wacoin_cost_per_message: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label>Días de prueba gratuita</label>
          <input
            type="number"
            min="1"
            value={settings.free_trial_days}
            onChange={(e) => setSettings({ ...settings, free_trial_days: e.target.value })}
          />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label><CreditCard size={14} /> Pasarela Activa</label>
          <select
            value={settings.payment_provider}
            onChange={(e) => setSettings({ ...settings, payment_provider: e.target.value })}
          >
            <option value="square">Square (Tarjeta / Checkout)</option>
            <option value="stripe">Stripe Checkout</option>
            <option value="none">Deshabilitada (Manual)</option>
          </select>
        </div>
        <div className="form-group">
          <label>Entorno de Pago</label>
          <select
            value={settings.payment_mode}
            onChange={(e) => setSettings({ ...settings, payment_mode: e.target.value })}
          >
            <option value="sandbox">Sandbox (Pruebas)</option>
            <option value="production">Producción (Real)</option>
          </select>
        </div>
      </div>

      {settings.payment_provider === 'square' && (
        <>
          <div className="toggle-row" style={{ borderColor: settings.payment_mode === 'production' ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.35)' }}>
            <div className="toggle-info">
              <div className="toggle-title">
                Modo Producción Square{' '}
                <span className={`status-badge ${settings.payment_mode === 'production' ? 'connected' : 'warning'}`} style={{ marginLeft: '8px' }}>
                  {settings.payment_mode === 'production' ? 'PRODUCCIÓN ACTIVA (Cobros Reales)' : 'SANDBOX (Pruebas)'}
                </span>
              </div>
              <div className="toggle-description">
                Activa este switch cuando hayas terminado las pruebas en Sandbox para cobrar con tus credenciales de Producción (MVL Marketing LLC).
              </div>
            </div>
            <button
              type="button"
              className={`toggle-switch ${settings.payment_mode === 'production' ? 'on' : ''}`}
              onClick={() =>
                setSettings({
                  ...settings,
                  payment_mode: settings.payment_mode === 'production' ? 'sandbox' : 'production',
                })
              }
            >
              <span className="toggle-knob" />
            </button>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Square Sandbox Application ID</label>
              <input
                type="text"
                value={settings.square_application_id || ''}
                onChange={(e) => setSettings({ ...settings, square_application_id: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Square Sandbox Location ID</label>
              <input
                type="text"
                value={settings.square_location_id || ''}
                onChange={(e) => setSettings({ ...settings, square_location_id: e.target.value })}
              />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label>Square Producción Application ID</label>
              <input
                type="text"
                value={settings.square_production_application_id || ''}
                onChange={(e) => setSettings({ ...settings, square_production_application_id: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Square Producción Location ID</label>
              <input
                type="text"
                value={settings.square_production_location_id || ''}
                onChange={(e) => setSettings({ ...settings, square_production_location_id: e.target.value })}
              />
            </div>
          </div>
        </>
      )}

      <div>
        <button type="submit" className="btn-primary" disabled={savingSettings}>
          {savingSettings ? <><Loader2 size={16} className="spin" /> Guardando…</> : <><Save size={16} /> Guardar Configuración</>}
        </button>
      </div>
    </form>
  )
}
