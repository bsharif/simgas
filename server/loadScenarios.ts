import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Scenario } from '../engine/scenario'
import { specToScenario } from '../engine/scenarios/dsl/interpret'
import { parseScenarioFile } from '../engine/scenarios/dsl/parse'
import { parseDurationSec, type ScenarioSpec } from '../engine/scenarios/dsl/schema'
import type { ScenarioMetadataMessage } from '../shared/protocol'

export interface ServerScenario {
  scenario: Scenario
  spec: ScenarioSpec
  debriefBody: string
  metadata: ScenarioMetadataMessage
}

/**
 * Parsed-once scenario content. The stateful `Scenario` (interpreter closure
 * with per-run state) is deliberately NOT cached — it is rebuilt fresh per
 * `start_scenario` so two rooms never share phase state.
 */
interface CachedScenario {
  spec: ScenarioSpec
  debriefBody: string
  metadata: ScenarioMetadataMessage
}

function toMetadata(spec: ScenarioSpec, debriefBody: string): ScenarioMetadataMessage {
  const rubric = {
    learning_objectives: spec.learning_objectives,
    critical_actions: spec.critical_actions,
    supporting_actions: spec.supporting_actions,
    dangerous_actions: spec.dangerous_actions,
    references: spec.references,
    guideline_version: spec.guideline_version,
    author: spec.author,
    reviewers: spec.reviewers,
    last_reviewed: spec.last_reviewed,
    license: spec.license,
  }
  const hasRubric = Object.values(rubric).some(value => value !== undefined)

  return {
    type: 'scenario_metadata',
    scenarioId: spec.id,
    label: spec.label,
    description: spec.description,
    debriefBody,
    qrh: spec.qrh,
    rubric: hasRubric ? rubric : undefined,
    phases: spec.phases.map(phase => ({
      id: phase.id,
      label: phase.label,
      enterWhen: phase.enter_when,
      enterDescription: phase.enter_description,
      resolveWhen: phase.resolve_when,
      resolveDescription: phase.resolve_description,
      failWhen: phase.fail_when,
      failDescription: phase.fail_description,
      events: phase.events.map(event => ({
        atSec: parseDurationSec(event.at),
        text: event.text,
      })),
      baseline: phase.baseline,
      snap: phase.snap ?? phase.fail_snap ?? phase.resolve_snap,
    })),
  }
}

/**
 * Resolve the scenarios directory independently of `process.cwd()` so the
 * built server (`node dist/server/index.js`) works when launched from
 * anywhere — a systemd unit, a process manager, or a double-click.
 *
 * Order: `SCENARIOS_DIR` env override, then the `scenarios/` dir found by
 * walking up from this module (covers both `server/` under tsx dev and
 * `dist/server/` under the tsup bundle).
 */
export function resolveScenariosDir(): string {
  const override = process.env.SCENARIOS_DIR
  if (override) return override

  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    join(here, '..', 'scenarios'), // dev: server/loadScenarios.ts
    join(here, '..', '..', 'scenarios'), // prod: dist/server/index.js
    join(here, '..', '..', '..', 'scenarios'),
  ]
  const found = candidates.find(dir => existsSync(dir))
  // Fall back to the dev layout so any error message names a real path.
  return found ?? candidates[0]
}

/**
 * Read and parse every `.md` scenario in `dir` once. Throws on the first
 * file that fails to parse, naming the file — so a malformed scenario fails
 * fast at boot rather than when a trainer clicks Start mid-lesson.
 */
export function loadScenarioSpecs(dir = resolveScenariosDir()): Map<string, CachedScenario> {
  const entries = readdirSync(dir)
    .filter(entry => entry.endsWith('.md'))
    .sort((a, b) => a.localeCompare(b))

  const specs = new Map<string, CachedScenario>()
  for (const entry of entries) {
    const filePath = join(dir, entry)
    const source = readFileSync(filePath, 'utf8')
    let parsed: ReturnType<typeof parseScenarioFile>
    try {
      parsed = parseScenarioFile(source, filePath)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      throw new Error(`Failed to parse scenario '${entry}': ${message}`, { cause: err })
    }
    specs.set(parsed.spec.id, {
      spec: parsed.spec,
      debriefBody: parsed.body,
      metadata: toMetadata(parsed.spec, parsed.body),
    })
  }
  return specs
}

let cache: Map<string, CachedScenario> | null = null

function getCache(): Map<string, CachedScenario> {
  if (!cache) cache = loadScenarioSpecs()
  return cache
}

/**
 * Eagerly (re)load the process-wide scenario cache. Call once at server boot
 * so parse failures surface immediately; returns the number of scenarios
 * loaded. Throws (with the offending file named) on any parse failure.
 */
export function initScenarioCache(dir?: string): number {
  cache = loadScenarioSpecs(dir)
  return cache.size
}

/** Test-only: drop the cache so the next access reloads from disk. */
export function resetScenarioCache(): void {
  cache = null
}

function buildFrom(cached: CachedScenario): ServerScenario {
  const scenario = specToScenario(cached.spec)
  scenario.debriefBody = cached.debriefBody
  return {
    scenario,
    spec: cached.spec,
    debriefBody: cached.debriefBody,
    metadata: cached.metadata,
  }
}

/**
 * Build a fresh `Scenario` (fresh interpreter state) for `id` from the cached
 * spec — a pure in-memory lookup + construct, no disk I/O. Returns undefined
 * for an unknown id.
 */
export function buildScenario(id: string): ServerScenario | undefined {
  const cached = getCache().get(id)
  return cached ? buildFrom(cached) : undefined
}

/**
 * All scenarios, each with a freshly-built `Scenario`. Retained for tooling
 * and tests; the server hot path uses `buildScenario(id)`. Passing an explicit
 * `dir` bypasses the cache (used by tests with a temp directory).
 */
export function loadScenarios(dir?: string): ServerScenario[] {
  const specs = dir ? loadScenarioSpecs(dir) : getCache()
  return [...specs.values()].map(buildFrom)
}
