import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildScenario,
  initScenarioCache,
  loadScenarioSpecs,
  loadScenarios,
  resetScenarioCache,
  resolveScenariosDir,
} from './loadScenarios'

afterEach(() => {
  resetScenarioCache()
  delete process.env.SCENARIOS_DIR
})

describe('loadScenarios', () => {
  it('loads markdown scenarios and exposes trainer metadata', () => {
    const scenarios = loadScenarios()
    const anaphylaxis = scenarios.find(entry => entry.scenario.id === 'anaphylaxis')

    expect(anaphylaxis).toBeDefined()
    expect(anaphylaxis?.scenario.label).toBe('Anaphylaxis')
    expect(anaphylaxis?.debriefBody).toContain('# Anaphylaxis')
    expect(anaphylaxis?.metadata).toMatchObject({
      type: 'scenario_metadata',
      scenarioId: 'anaphylaxis',
      label: 'Anaphylaxis',
      phases: [
        {
          id: 'stable',
          events: [{ atSec: 5, text: '→ IV antibiotic administered' }],
          baseline: { hr: 78, spo2: 99, nibp: { sys: 120, dia: 80, map: 93 }, etco2: 5 },
        },
        {
          id: 'onset',
          enterWhen: 'time > 5',
          events: [
            { atSec: 10, text: '⚠ HR rising, BP falling — possible anaphylaxis' },
            { atSec: 20, text: '⚠ Bronchospasm — airway pressure rising, SpO₂ dropping' },
          ],
          baseline: { hr: 130, spo2: 88, nibp: { sys: 70, dia: 50, map: 58 }, etco2: 4 },
          snap: { capnographyShape: 'bronchospasm' },
        },
        {
          id: 'untreated',
          enterWhen: "time > 30 && !any('adrenaline-*')",
          failWhen: 'phase_elapsed > 60',
          events: [{ atSec: 30, text: '⚠ Severe hypotension — risk of cardiac arrest' }],
          baseline: { hr: 155, spo2: 70, nibp: { sys: 40, dia: 30, map: 33 }, etco2: 3 },
          snap: { ecgRhythm: 'asystole', hr: 0, spo2: 0, nibp: { sys: 0, dia: 0, map: 0 } },
        },
        {
          id: 'iatrogenic-collapse',
          enterWhen: "any('propofol') && !any('adrenaline-*')",
          failWhen: 'phase_elapsed > 45',
        },
        {
          id: 'recovery',
          enterWhen: "any('adrenaline-*')",
          resolveWhen: "phase_elapsed > 90 && fio2 >= 0.8 && any('fluid-bolus') && any('stop-trigger')",
          baseline: { hr: 85, spo2: 99, nibp: { sys: 125, dia: 78, map: 94 }, etco2: 5 },
          snap: { capnographyShape: 'normal' },
        },
      ],
    })
  })

  it('includes debrief body and rubric in the metadata sent to clients', () => {
    const scenarios = loadScenarios()
    const anaphylaxis = scenarios.find(entry => entry.scenario.id === 'anaphylaxis')

    expect(anaphylaxis?.metadata.debriefBody).toContain('# Anaphylaxis')
    expect(anaphylaxis?.metadata.qrh).toContain('Anaphylaxis')
    expect(anaphylaxis?.metadata.rubric?.critical_actions?.map(action => action.id)).toContain('adrenaline-1|adrenaline-10')
  })

  it('resolves the scenarios directory independent of process.cwd()', () => {
    const original = process.cwd()
    const scratch = mkdtempSync(join(tmpdir(), 'simgas-cwd-'))
    try {
      process.chdir(scratch)
      // No scenarios/ dir under the temp cwd, yet loading still works because
      // resolution is relative to the module, not the working directory.
      const scenarios = loadScenarios()
      expect(scenarios.find(entry => entry.scenario.id === 'anaphylaxis')).toBeDefined()
    } finally {
      process.chdir(original)
      rmSync(scratch, { recursive: true, force: true })
    }
  })

  it('honours the SCENARIOS_DIR override', () => {
    const dir = mkdtempSync(join(tmpdir(), 'simgas-scen-'))
    try {
      const realDir = resolveScenariosDir()
      cpSync(join(realDir, 'anaphylaxis.md'), join(dir, 'anaphylaxis.md'))
      process.env.SCENARIOS_DIR = dir

      const count = initScenarioCache()
      expect(count).toBe(1)
      expect(buildScenario('anaphylaxis')).toBeDefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('buildScenario performs no disk I/O after the cache is initialised', () => {
    const dir = mkdtempSync(join(tmpdir(), 'simgas-noio-'))
    const realDir = resolveScenariosDir()
    cpSync(join(realDir, 'anaphylaxis.md'), join(dir, 'anaphylaxis.md'))

    initScenarioCache(dir)
    // Delete the source directory entirely — a cached lookup must not touch it.
    rmSync(dir, { recursive: true, force: true })

    const built = buildScenario('anaphylaxis')
    expect(built).toBeDefined()
    expect(built?.scenario.id).toBe('anaphylaxis')
  })

  it('builds a fresh Scenario per call so two rooms never share interpreter state', () => {
    initScenarioCache()
    const a = buildScenario('anaphylaxis')
    const b = buildScenario('anaphylaxis')
    expect(a).toBeDefined()
    expect(b).toBeDefined()
    // Distinct Scenario instances — separate interpreter closures/state.
    expect(a?.scenario).not.toBe(b?.scenario)
  })

  it('returns undefined for an unknown scenario id', () => {
    initScenarioCache()
    expect(buildScenario('does-not-exist')).toBeUndefined()
  })

  it('fails fast naming the file when a scenario cannot be parsed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'simgas-bad-'))
    try {
      writeFileSync(join(dir, 'broken.md'), '---\nnot: [valid, scenario\n---\nbody')
      expect(() => loadScenarioSpecs(dir)).toThrow(/broken\.md/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('loads every committed scenario file without error', () => {
    const dir = resolveScenariosDir()
    const fileCount = readdirSync(dir).filter(entry => entry.endsWith('.md')).length
    expect(loadScenarioSpecs(dir).size).toBe(fileCount)
  })
})
