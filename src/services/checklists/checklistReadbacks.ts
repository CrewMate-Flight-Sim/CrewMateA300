import { playSoundSequence } from "@/services/audio/playSounds"
import { useTelemetryStore } from "@/store/telemetryStore"
import type { ChecklistItem } from "@/types/checklist"

async function playBaroConfirmation(spoken: string): Promise<void> {
  const WORD_TO_DIGIT: Record<string, string> = {
    zero: "0",
    one: "1",
    two: "2",
    three: "3",
    four: "4",
    five: "5",
    six: "6",
    seven: "7",
    eight: "8",
    nine: "9",
    niner: "9"
  }

  console.log("[ChecklistReadbacks] spoken:", spoken)

  // Determine MB vs INHG from the first spoken digit.
  const spokenWords = spoken.toLowerCase().split(/\s+/)
  const wordDigits = spokenWords.map((w) => WORD_TO_DIGIT[w]).filter((d): d is string => Boolean(d))
  let firstDigit: string | null = wordDigits.length ? wordDigits[0] : null
  if (!firstDigit) {
    const m = spoken.match(/\b(\d)/)
    if (m) firstDigit = m[1]
  }

  console.log("[ChecklistReadbacks] firstDigit:", firstDigit, "wordDigits:", wordDigits)

  const unit =
    firstDigit === "1" || firstDigit === "9" ? "MB" : firstDigit === "2" || firstDigit === "3" ? "INHG" : null

  console.log("[ChecklistReadbacks] unit:", unit)

  if (unit) {
    const t = useTelemetryStore.getState().telemetry
    const keys =
      unit === "MB"
        ? ["iniAltimeterMbCopilot1", "iniAltimeterMbCopilot2", "iniAltimeterMbCopilot3", "iniAltimeterMbCopilot4"]
        : [
            "iniAltimeterInhgCopilot1",
            "iniAltimeterInhgCopilot2",
            "iniAltimeterInhgCopilot3",
            "iniAltimeterInhgCopilot4"
          ]
    const reads = keys.map((k) => (t ? t[k as keyof typeof t] : null))
    console.log("[ChecklistReadbacks] telemetry reads:", reads)
    const digits = reads.map((v) => (v === null || v === undefined ? null : String(Math.round(v as number))))
    if (digits.every((d): d is string => d !== null && /^\d$/.test(d))) {
      const trimmed = [...digits]
      while (trimmed.length > 3 && trimmed[0] === "0") trimmed.shift()
      const filenames = [...trimmed.map((d) => `${d}.ogg`), "set.ogg"]
      console.log("[ChecklistReadbacks] playing:", filenames)
      await playSoundSequence(filenames)
      return
    }
    console.log("[ChecklistReadbacks] invalid reads, falling back")
  }

  // Fallback: parse digits from speech
  let digits: string[] = []
  if (wordDigits.length >= 2) {
    digits = wordDigits
  } else {
    const numericMatch = spoken.match(/\b(\d{3,4})\b/)
    if (numericMatch) {
      digits = numericMatch[1].split("")
    }
  }

  if (digits.length === 0) {
    console.log("[ChecklistReadbacks] no digits, aborting")
    return
  }

  const filenames = [...digits.map((d) => `${d}.ogg`), "set.ogg"]
  console.log("[ChecklistReadbacks] playing fallback:", filenames)
  await playSoundSequence(filenames)
}

async function playTakeoffConfirmation(): Promise<void> {
  const t = useTelemetryStore.getState().telemetry
  if (t === null) return

  const digits = (n: number) =>
    String(Math.round(n))
      .split("")
      .map((d) => `${d}.ogg`)

  const filenames: string[] = ["v1.ogg", ...digits(t.v1), "vr.ogg", ...digits(t.vr), "v2.ogg", ...digits(t.v2)]

  if (t.thrustRatingMode === 6) {
    const flexTemp = t.iniFlexTemperature ?? 0
    filenames.push("flex.ogg", ...digits(flexTemp))
  } else {
    filenames.push("TOGA.ogg")
  }

  await playSoundSequence(filenames)
}

export async function playReadback(item: ChecklistItem, spoken: string): Promise<void> {
  if (item.baro_confirmation) await playBaroConfirmation(spoken)
  if (item.takeoff_confirmation) await playTakeoffConfirmation()
}
