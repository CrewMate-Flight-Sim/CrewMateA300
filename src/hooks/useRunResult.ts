import { useEffect, useState } from "react"

import { useChecklistStore } from "@/store/checklistStore"
import { useFlowStore } from "@/store/flowStore"

const RESULT_MS = 8000

// Some names already have the word in them
const withKind = (name: string, kind: "flow" | "checklist") =>
  name.toLowerCase().includes(kind) ? name : `${name} ${kind}`

// Names the flow or checklist that just ended, for a few seconds
export function useRunResult(): string | null {
  const [result, setResult] = useState<string | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const show = (text: string) => {
      clearTimeout(timer)
      setResult(text)
      timer = setTimeout(() => setResult(null), RESULT_MS)
    }
    const unsubscribeFlow = useFlowStore.subscribe((state, prev) => {
      if (prev.executionState !== "running" || !state.currentFlow) return
      const hasFailures = state.stepStatuses.includes("failed")
      if (state.executionState === "completed" && !hasFailures)
        show(`${withKind(state.currentFlow.name, "flow")} complete`)
      if (state.executionState === "aborted") show(`${withKind(state.currentFlow.name, "flow")} stopped`)
    })
    const unsubscribeChecklist = useChecklistStore.subscribe((state, prev) => {
      if (prev.executionState !== "running" || !state.currentChecklist) return
      if (state.executionState === "completed") show(`${withKind(state.currentChecklist.name, "checklist")} complete`)
      if (state.executionState === "aborted") show(`${withKind(state.currentChecklist.name, "checklist")} stopped`)
    })
    return () => {
      clearTimeout(timer)
      unsubscribeFlow()
      unsubscribeChecklist()
    }
  }, [])

  return result
}
