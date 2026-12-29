import { getA300Variant } from "@/services/a300Variant"
import { playSound, playSoundAndWait } from "@/services/audio/playSounds"
import { findPassingRule } from "@/services/checklists/checklistChecks"
import { getChecklistById } from "@/services/checklists/checklistLoader"
import { playReadback } from "@/services/checklists/checklistReadbacks"
import { waitForValidResponse } from "@/services/checklists/checklistSpeech"
import { useCabinReadyTimerStore } from "@/store/cabinReadyTimerStore"
import { useChecklistStore } from "@/store/checklistStore"
import { useSettingsStore } from "@/store/settingsStore"
import { useVoiceHintProgressStore } from "@/store/voiceHintProgressStore"
import type { ChecklistItem } from "@/types/checklist"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const BLOCKED_CHECKLISTS = new Set(["before_takeoff_to_the_line", "before_takeoff_below_the_line"])

// ---------------------------------------------------------------------------
// Checklist runner
// ---------------------------------------------------------------------------

type ItemResult = "passed" | "failed"

class ChecklistRunner {
  private abortController: AbortController | null = null

  // ── Public API ────────────────────────────────────────────────────────────

  abort(): void {
    this.abortController?.abort()
    this.abortController = null
  }

  async execute(checklistId: string): Promise<void> {
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }

    const store = useChecklistStore.getState()
    const checklist = getChecklistById(checklistId)
    if (!checklist) {
      store.setError(`Checklist "${checklistId}" not found`)
      return
    }

    const preconditionError = this.checkPreconditions(checklistId)
    if (preconditionError) {
      playSound("cabin_not_secure.ogg")
      store.setError(preconditionError)
      return
    }

    store.setChecklist(checklist)

    const controller = new AbortController()
    this.abortController = controller
    const { signal } = controller

    try {
      const allPassed = await this.runItems(checklist.items, signal)
      await playSoundAndWait(checklist.completion)
      store.setExecutionState(allPassed ? "completed" : "error")
      this.onChecklistCompleted(checklist.id, getA300Variant() == "cargo")
    } catch (err) {
      if (signal.aborted) {
        // If another checklist replaced this one, the status already belongs to the new checklist
        if (!this.abortController) store.setExecutionState("aborted")
      } else {
        store.setError(String(err))
      }
    } finally {
      // A replaced checklist can end after the new one starts, and must not clear the new one's controller
      if (this.abortController === controller) this.abortController = null
    }
  }

  // ── Precondition checks ───────────────────────────────────────────────────

  private checkPreconditions(checklistId: string): string | null {
    const cabinTimer = useCabinReadyTimerStore.getState()
    if (cabinTimer.isRunning && BLOCKED_CHECKLISTS.has(checklistId)) {
      return "Cannot start before takeoff checklist - cabin ready timer is running"
    }
    return null
  }

  // ── Item iteration ────────────────────────────────────────────────────────

  // Without "hold on incorrect" a failed item is skipped, so the checklist can end with one
  private async runItems(items: ChecklistItem[], signal: AbortSignal): Promise<boolean> {
    let allPassed = true
    for (let i = 0; i < items.length; i++) {
      signal.throwIfAborted()
      useChecklistStore.getState().setStepIndex(i)
      const result = await this.executeItem(items[i], i, signal)
      signal.throwIfAborted()
      if (result !== "passed") allPassed = false
    }
    return allPassed
  }

  // ── Single item execution ─────────────────────────────────────────────────

  private async executeItem(item: ChecklistItem, index: number, signal: AbortSignal): Promise<ItemResult> {
    const { setStepStatus } = useChecklistStore.getState()
    setStepStatus(index, "active")

    if (!item.challenge) {
      setStepStatus(index, "complete")
      return "passed"
    }

    const result = await this.runInteractiveItem(item, signal)
    // The step statuses may already belong to the checklist that replaced this one
    signal.throwIfAborted()

    if (result === "failed") {
      setStepStatus(index, "failed")
      return result
    }

    if (item.copilot_response) {
      await playSoundAndWait(item.copilot_response)
      signal.throwIfAborted()
    }

    setStepStatus(index, "complete")
    return result
  }

  private async runInteractiveItem(item: ChecklistItem, signal: AbortSignal): Promise<ItemResult> {
    const responseList = item.response ?? []
    const hold = () => useSettingsStore.getState().holdOnIncorrect

    while (true) {
      signal.throwIfAborted()
      await playSoundAndWait(item.challenge!)
      signal.throwIfAborted()

      const spoken = await waitForValidResponse(item, responseList, signal)
      signal.throwIfAborted()
      // Null only comes from a cancel, which already threw
      if (spoken === null) return "failed"

      if (item.validations?.length) {
        const rule = await findPassingRule(item.validations, spoken, signal)

        if (!rule) {
          await playSoundAndWait(item.incorrect ?? "are_you_sure.ogg")
          if (hold()) continue
          return "failed"
        }

        if (rule.copilot_response) {
          await playSoundAndWait(rule.copilot_response)
        }
      }

      await playReadback(item, spoken)
      return "passed"
    }
  }

  // ── Completion side-effects ───────────────────────────────────────────────

  private onChecklistCompleted(checklistId: string, cargo: boolean): void {
    useVoiceHintProgressStore.getState().recordChecklistCompleted(checklistId)

    if (checklistId === "after_start" && !cargo) {
      // Shorten the timer slightly because they've been working during engine start
      const duration = 1 + Math.random() * 3
      useCabinReadyTimerStore.getState().startTimer(duration)
      console.log(`[CabinReadyTimer] Final walk-through in progress...`)
    }
    if (checklistId === "parking") {
      useVoiceHintProgressStore.getState().resetForColdGround()
    }
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton + public API
// ---------------------------------------------------------------------------

const runner = new ChecklistRunner()

export const executeChecklist = (checklistId: string): Promise<void> => runner.execute(checklistId)
export const abortChecklist = (): void => runner.abort()
