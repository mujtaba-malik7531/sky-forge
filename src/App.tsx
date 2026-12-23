import { useCallback, useEffect, useState } from 'react'
import { loadSettings, saveSettings, type GameSettings } from './settings'
import { getTask, type TaskState } from './sim/tasks'
import type { SimConfig } from './sim/Simulator'
import type { AircraftId } from './data/aircraft'
import type { AirportId } from './data/airports'
import { loadPlan, planFromTask, savePlan, type FlightPlan, type Screen } from './ui/plan'
import { loadRecords, storeRecord, type TaskRecord } from './ui/Records'
import { Logo } from './ui/Brand'
import { HomeScreen } from './ui/HomeScreen'
import { HangarScreen } from './ui/HangarScreen'
import { PlannerScreen } from './ui/PlannerScreen'
import { SimulatorScreen } from './ui/SimulatorScreen'
import { SettingsPanel } from './ui/SettingsPanel'
import { SiteFooter } from './ui/SiteFooter'
import { IconArrowRight, IconSettings } from './ui/Icons'

const NAV: { id: Screen; label: string; short: string }[] = [
  { id: 'home', label: 'Home', short: 'Home' },
  { id: 'hangar', label: 'Hangar', short: 'Hangar' },
  { id: 'planner', label: 'Flight planner', short: 'Plan' },
]

function loadInitialPlan(): FlightPlan {
  const p = loadPlan()
  if (p.taskId) {
    const t = getTask(p.taskId)
    if (t) return planFromTask(t)
    return { ...p, taskId: null, mode: 'free' }
  }
  return p
}

export default function App() {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings())
  const [plan, setPlan] = useState<FlightPlan>(() => loadInitialPlan())
  const [records, setRecords] = useState<Record<string, TaskRecord>>(() => loadRecords())
  const [screen, setScreen] = useState<Screen>('home')
  const [simConfig, setSimConfig] = useState<SimConfig | null>(null)
  const [simKey, setSimKey] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [overScrolled, setOverScrolled] = useState(false)

  useEffect(() => {
    if (screen !== 'home') return
    const onScroll = () => setOverScrolled(window.scrollY > 28)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [screen])

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    savePlan(plan)
  }, [plan])

  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
  }, [])

  const go = useCallback((next: Screen) => {
    setScreen(next)
    window.scrollTo({ top: 0 })
  }, [])

  const launch = useCallback(() => {
    const task = getTask(plan.taskId ?? undefined)
    if (plan.mode !== 'free' && !task) return
    setSimConfig({
      aircraftId: plan.aircraftId,
      airportId: plan.airportId,
      weatherId: plan.weatherId,
      hour: plan.hour,
      quality: settings.quality,
      taskId: task ? task.id : null,
    })
    setSimKey((k) => k + 1)
    setScreen('sim')
  }, [plan, settings.quality])

  const launchTask = useCallback(
    (taskId: string) => {
      const t = getTask(taskId)
      if (!t) return
      const next = planFromTask(t)
      setPlan(next)
      setSimConfig({
        aircraftId: next.aircraftId,
        airportId: next.airportId,
        weatherId: next.weatherId,
        hour: next.hour,
        quality: settings.quality,
        taskId: t.id,
      })
      setSimKey((k) => k + 1)
      setScreen('sim')
    },
    [settings.quality],
  )

  const handleTaskComplete = useCallback((state: TaskState) => {
    const score = state.landing?.score ?? (state.passed ? 100 : 0)
    const all = storeRecord(state.taskId, {
      score,
      stars: state.stars,
      passed: !!state.passed,
      date: Date.now(),
    })
    setRecords({ ...all })
  }, [])

  // Global shortcuts on non-flight screens: Esc closes settings modal.
  useEffect(() => {
    if (!settingsOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') setSettingsOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [settingsOpen])

  /* ------------------------------- Simulator ------------------------------- */
  if (screen === 'sim' && simConfig) {
    return (
      <SimulatorScreen
        key={simKey}
        config={simConfig}
        settings={settings}
        onSettingsChange={updateSettings}
        onExit={() => {
          setSimConfig(null)
          setScreen('planner')
          window.scrollTo({ top: 0 })
        }}
        onNextTask={launchTask}
        onTaskComplete={handleTaskComplete}
      />
    )
  }

  return (
    <div className="app">
      <header className={`topbar ${screen === 'home' ? 'is-over' : ''} ${overScrolled ? 'is-scrolled' : ''}`}>
        <div className="container topbar-inner">
          <button
            type="button"
            className="topbar-brand"
            onClick={() => {
              setPlan((p) => ({ ...p, aircraftId: p.aircraftId }))
              go('home')
            }}
            aria-label="SkyForge home"
          >
            <Logo />
          </button>

          <nav className="topnav" aria-label="Primary">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`nav-link ${screen === n.id ? 'is-active' : ''}`}
                aria-current={screen === n.id ? 'page' : undefined}
                onClick={() => go(n.id)}
              >
                <span className="nav-full">{n.label}</span>
                <span className="nav-short">{n.short}</span>
              </button>
            ))}
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm topbar-fly"
              onClick={() => {
                if (screen === 'planner') launch()
                else go('planner')
              }}
            >
              <span className="fly-full">{screen === 'planner' ? 'Launch' : 'Start flight'}</span>
              <span className="fly-short">{screen === 'planner' ? 'Go' : 'Fly'}</span>
              <IconArrowRight size={15} />
            </button>
            <button type="button" className="icon-btn topbar-gear" onClick={() => setSettingsOpen(true)} aria-label="Open settings">
              <IconSettings size={19} />
            </button>
          </div>
        </div>
      </header>

      <main>
        {screen === 'home' && (
          <HomeScreen
            aircraftId={plan.aircraftId}
            airportId={plan.airportId}
            onSelectAircraft={(id: AircraftId) => setPlan((p) => ({ ...p, aircraftId: id }))}
            onHangar={(id?: AircraftId) => {
              if (id) setPlan((p) => ({ ...p, aircraftId: id }))
              go('hangar')
            }}
            onPlan={(patch) => {
              if (patch) setPlan((p) => ({ ...p, ...patch }))
              go('planner')
            }}
          />
        )}

        {screen === 'hangar' && (
          <HangarScreen
            aircraftId={plan.aircraftId}
            onSelect={(id) => setPlan((p) => ({ ...p, aircraftId: id }))}
            onPlan={(id) => {
              setPlan((p) => ({ ...p, aircraftId: id, mode: 'free', taskId: null }))
              go('planner')
            }}
          />
        )}

        {screen === 'planner' && (
          <PlannerScreen
            plan={plan}
            records={records}
            quality={settings.quality}
            onChange={(patch) => setPlan((p) => ({ ...p, ...patch }))}
            onChangeQuality={(q) => updateSettings({ quality: q })}
            onLaunch={launch}
          />
        )}
      </main>

      {screen !== 'sim' && (
        <SiteFooter
          onHome={() => go('home')}
          onHangar={(id?: AircraftId) => {
            if (id) setPlan((p) => ({ ...p, aircraftId: id }))
            go('hangar')
          }}
          onPlanner={() => go('planner')}
          onPlanFrom={(airportId: AirportId) => {
            setPlan((p) => ({ ...p, airportId, mode: 'free', taskId: null }))
            go('planner')
          }}
          onSelectAircraft={(aircraftId: AircraftId) => {
            setPlan((p) => ({ ...p, aircraftId }))
            go('hangar')
          }}
        />
      )}

      {settingsOpen && <SettingsPanel settings={settings} onChange={updateSettings} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
