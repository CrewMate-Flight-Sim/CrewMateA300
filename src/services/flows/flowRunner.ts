import { readSimvar, simvarSet } from "@/api/simvarApi"
import { delay } from "@/lib/utils"
import { playSound, playSoundAndWait } from "@/services/audio/playSounds"
import { moveFlapsLever } from "@/services/flapsLever"
import { getFlowById, resolveFlow } from "@/services/flows/flowLoader"
import { postLandingCooldown } from "@/services/postLandingCooldown"
import { useCabinReadyTimerStore } from "@/store/cabinReadyTimerStore"
import { useFlowStore } from "@/store/flowStore"
import { usePerformanceStore } from "@/store/performanceStore"
import { useSettingsStore } from "@/store/settingsStore"
import { useTelemetryStore } from "@/store/telemetryStore"
import { useVoiceHintProgressStore } from "@/store/voiceHintProgressStore"
import type { Flow, FlowStep, FlowConditionValue } from "@/types/flow"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STEP_DELAY = { MIN: 500, MAX: 1500 }
const STEP_VERIFY = { RETRIES: 5, DELAY: 300, SOUND_AFTER_DELAY: 1000 }

const BLOCKED_FLOWS = new Set(["before_takeoff"])
const GROUND_ONLY_FLOWS = new Set(["shutdown", "secure"])
const FUZZY_EPS = 0.5

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

const getRandomStepDelay = () => Math.random() * (STEP_DELAY.MAX - STEP_DELAY.MIN) + STEP_DELAY.MIN
const fuzzyEquals = (a: number, b: number, eps = FUZZY_EPS) => Math.abs(a - b) < eps
const toNumber = (v: number | string) => (typeof v === "string" ? parseFloat(v) : v)

// ---------------------------------------------------------------------------
// SimVar I/O
// ---------------------------------------------------------------------------

async function writeSimvar(expression: string): Promise<void> {
  try {
    await simvarSet(expression)
  } catch (err) {
    console.error(`[FlowRunner] Failed to write "${expression}":`, err)
    throw err
  }
}

// ---------------------------------------------------------------------------
// Condition evaluation
// ---------------------------------------------------------------------------

function resolveFlowOption(path: string): unknown {
  const { takeoff, landing } = usePerformanceStore.getState()
  const { lightsControlMode } = useSettingsStore.getState()
  const root: Record<string, unknown> = {
    takeoff,
    landing,
    settings: { lightsControlMode }
  }
  return path.split(".").reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== "object") return undefined
    return (acc as Record<string, unknown>)[key]
  }, root)
}

function optionMatchesExpected(actual: unknown, expected: FlowConditionValue): boolean {
  if (typeof actual === "number" && typeof expected === "number") return fuzzyEquals(actual, expected)
  const a = Number(actual)
  const e = Number(expected)
  if (!Number.isNaN(a) && !Number.isNaN(e)) return fuzzyEquals(a, e)
  return String(actual) === String(expected)
}

function simvarMatchesExpected(actual: number | null, expected: FlowConditionValue, strict?: boolean): boolean {
  if (typeof expected !== "number" && typeof expected !== "string") return false
  if (strict) return actual !== null && Math.abs(actual - toNumber(expected)) < 0.01
  return actual !== null && fuzzyEquals(actual, toNumber(expected))
}

async function shouldExecuteStep(step: FlowStep): Promise<boolean> {
  const condition = step.only_if
  if (!condition) return true

  if ("option" in condition) {
    const optionValue = resolveFlowOption(condition.option)
    if (optionValue === undefined) {
      console.warn(`[FlowRunner] Step "${step.label}" condition option not found: "${condition.option}"`)
      return false
    }
    return condition.one_of.some((expected) => optionMatchesExpected(optionValue, expected))
  }

  const conditionValue = await readSimvar(condition.read)
  if (conditionValue === null) {
    console.warn(`[FlowRunner] Step "${step.label}" condition read failed for "${condition.read}"`)
    return false
  }

  return condition.one_of.some((expected) => simvarMatchesExpected(conditionValue, expected))
}

// ---------------------------------------------------------------------------
// Flow runner
// ---------------------------------------------------------------------------

class FlowRunner {
  private abortController: AbortController | null = null

  private checkPreconditions(flowId: string): string | null {
    const { telemetry } = useTelemetryStore.getState()

    if (telemetry && telemetry.onGround < 0.5 && GROUND_ONLY_FLOWS.has(flowId)) {
      return "This flow can only run on the ground."
    }

    if (BLOCKED_FLOWS.has(flowId) && useCabinReadyTimerStore.getState().isRunning) {
      void playSound("cabin_not_secure.ogg")
      return "The cabin is not ready for takeoff yet."
    }

    return null
  }

  // ── Public API ────────────────────────────────────────────────────────────

  abort(): void {
    this.abortController?.abort()
    this.abortController = null
    useFlowStore.getState().setExecutionState("aborted")
  }

  async execute(flowId: string): Promise<void> {
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }

    const store = useFlowStore.getState()
    const rawFlow = getFlowById(flowId)
    if (!rawFlow) {
      store.setError(`Flow "${flowId}" not found`)
      return
    }

    const preconditionError = this.checkPreconditions(flowId)
    if (preconditionError) {
      // No current flow tells the status panel that this one never started
      store.reset()
      store.setError(preconditionError)
      return
    }

    const flow = resolveFlow(rawFlow)
    store.setFlow(flow)
    store.setExecutionState("running")

    const controller = new AbortController()
    this.abortController = controller
    const { signal } = controller

    try {
      await this.playFlowStartSound(flow, signal)
      await this.runSteps(flow, signal)
      signal.throwIfAborted()

      useFlowStore.getState().setExecutionState("completed")
      this.onFlowCompleted(flow)

      await this.playFlowEndSound(flow)
    } catch (err) {
      if (signal.aborted) {
        // If another flow replaced this one, the status already belongs to the new flow
        if (!this.abortController) useFlowStore.getState().setExecutionState("aborted")
      } else {
        useFlowStore.getState().setError(err instanceof Error ? err.message : String(err))
        useFlowStore.getState().setExecutionState("error")
      }
    } finally {
      // A replaced flow can end after the new one starts, and must not clear the new one's controller
      if (this.abortController === controller) this.abortController = null
    }
  }

  // ── Step iteration ────────────────────────────────────────────────────────

  private async runSteps(flow: Flow, signal: AbortSignal): Promise<void> {
    const { setStepIndex, setStepStatus } = useFlowStore.getState()
    const lastIdx = flow.steps.length - 1

    for (let i = 0; i <= lastIdx; i++) {
      signal.throwIfAborted()
      const step = flow.steps[i]
      setStepIndex(i)
      setStepStatus(i, "executing")

      if (!(await shouldExecuteStep(step))) {
        setStepStatus(i, "skipped")
        if (i < lastIdx && !step.skip_delay) await this.abortableSleep(getRandomStepDelay(), signal)
        continue
      }

      await this.executeStep(step, i, flow, signal)
      if (i < lastIdx && !step.skip_delay) await this.abortableSleep(getRandomStepDelay(), signal)
    }
  }

  // ── Single step execution ─────────────────────────────────────────────────

  private async executeStep(step: FlowStep, index: number, flow: Flow, signal: AbortSignal): Promise<void> {
    const { setStepStatus } = useFlowStore.getState()

    if (index > 0 && flow.steps[index - 1]?.skip_delay) {
      await this.abortableSleep(100, signal)
    }

    const expectedValue = toNumber(step.expect)
    const currentValue = await readSimvar(step.read)
    signal.throwIfAborted()

    console.log(`[FlowRunner] Step "${step.label}": read=${currentValue}, expect=${step.expect}`)

    if (simvarMatchesExpected(currentValue, step.expect, step.strict_verify)) {
      if (step.wait_ms) await this.abortableSleep(step.wait_ms, signal)
      setStepStatus(index, "skipped")
      return
    }
    if (step.flaps_lever) await moveFlapsLever(expectedValue)

    await writeSimvar(step.on)
    signal.throwIfAborted()

    await this.handlePostWrite(step, signal)

    if (step.hold_ms) {
      await this.abortableSleep(step.hold_ms, signal)
      const releaseExpr = step.on.replace(/^-?\d+\s+/, "0 ")
      await writeSimvar(releaseExpr)
      signal.throwIfAborted()
    }

    await this.verifyAndFinish(step, index, signal)
  }

  // ── Post-write phase ──────────────────────────────────────────────────────

  private async handlePostWrite(step: FlowStep, signal: AbortSignal): Promise<void> {
    if (step.sound_on_execute) await this.playSyncSound(step.sound_on_execute, signal, step.sound_pack)
    if (step.wait_ms) await this.abortableSleep(step.wait_ms, signal)
  }

  // ── Verify phase ──────────────────────────────────────────────────────────

  private async verifyAndFinish(step: FlowStep, index: number, signal: AbortSignal): Promise<void> {
    const { setStepStatus } = useFlowStore.getState()

    if (step.skip_verify) {
      setStepStatus(index, "done")
      await this.playSoundAfterExecute(step, signal)
      return
    }

    setStepStatus(index, "verifying")

    let verified = false
    for (let attempt = 0; attempt < STEP_VERIFY.RETRIES; attempt++) {
      signal.throwIfAborted()
      if (!step.skip_delay) await delay(STEP_VERIFY.DELAY)
      const newValue = await readSimvar(step.read)
      signal.throwIfAborted()
      if (simvarMatchesExpected(newValue, step.expect, step.strict_verify)) {
        verified = true
        break
      }
    }

    if (!verified) {
      console.warn(`[FlowRunner] Step "${step.label}" verification failed (expected ${step.expect})`)
      setStepStatus(index, "failed")
      return
    }

    setStepStatus(index, "done")
    await this.playSoundAfterExecute(step, signal)
  }

  // ── Sound helpers ─────────────────────────────────────────────────────────

  private async playSyncSound(soundFile: string, signal?: AbortSignal, pack?: string): Promise<void> {
    await playSoundAndWait(soundFile, pack ? { pack } : undefined)
    signal?.throwIfAborted()
  }

  private async playFlowStartSound(flow: Flow, signal: AbortSignal): Promise<void> {
    if (flow.sound_start) await this.playSyncSound(flow.sound_start, signal)
  }

  private async playFlowEndSound(flow: Flow): Promise<void> {
    if (flow.sound_end) await this.playSyncSound(flow.sound_end)
  }

  private async playSoundAfterExecute(step: FlowStep, signal: AbortSignal): Promise<void> {
    if (!step.sound_after_execute) return
    if (!step.skip_delay) await this.abortableSleep(STEP_VERIFY.SOUND_AFTER_DELAY, signal)
    await this.playSyncSound(step.sound_after_execute, signal)
  }

  // ── Flow completion side-effects ──────────────────────────────────────────

  private onFlowCompleted(flow: Flow): void {
    postLandingCooldown.flowCompleted(flow.id)
    const voiceHints = useVoiceHintProgressStore.getState()
    voiceHints.recordFlowCompleted(flow.id)
  }

  // ── Abort / sleep helpers ─────────────────────────────────────────────────

  private async abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
    for (let elapsed = 0; elapsed < ms; elapsed += 100) {
      signal.throwIfAborted()
      await delay(Math.min(100, ms - elapsed))
    }
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton + public API
// ---------------------------------------------------------------------------

const runner = new FlowRunner()

export const executeFlow = (flowId: string): Promise<void> => runner.execute(flowId)
export const abortFlow = (): void => runner.abort()

// Clears failed steps that have taken effect since, like a switch the PF set by hand
export async function recheckFailedSteps(): Promise<void> {
  const { currentFlow, stepStatuses } = useFlowStore.getState()
  if (!currentFlow) return

  for (const [i, step] of currentFlow.steps.entries()) {
    if (stepStatuses[i] !== "failed") continue
    if (!simvarMatchesExpected(await readSimvar(step.read), step.expect, step.strict_verify)) continue
    const now = useFlowStore.getState()
    // A flow started during the read has its own steps
    if (now.currentFlow !== currentFlow || now.executionState === "running") return
    now.setStepStatus(i, "done")
  }
}
