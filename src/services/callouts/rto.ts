import { playSound, isSoundPlaying } from "@/services/audio/playSounds"
import { isBraking, isReverseSelected } from "@/services/callouts/indications"
import type { Telemetry } from "@/store/telemetryStore"

// FCOM PRO-ABN-ABN-00: REVERSE GREEN, then DECEL or NO DECEL; there is no spoilers call

interface RtoState {
  active: boolean
  phase: "reverse" | "decel"
  phaseStartTime: number
}

const RTO_ARM_MIN_IAS = 40
const RTO_END_IAS = 30
const RTO_REVERSER_TIMEOUT = 3000
const RTO_DECEL_TIMEOUT = 5000

export const newRtoState = (): RtoState => ({ active: false, phase: "reverse", phaseStartTime: 0 })

// Only on the ground above 40 kt, so a stray "stop" at the gate or in the cruise does nothing
export function startRto(rto: RtoState, t: Telemetry | null) {
  if (!t || !t.onGround || t.ias <= RTO_ARM_MIN_IAS) return
  Object.assign(rto, newRtoState(), { active: true, phaseStartTime: Date.now() })
}

function handleReversePhase(rto: RtoState, t: Telemetry, now: number) {
  const isSelected = isReverseSelected(t)
  if (!isSelected && now - rto.phaseStartTime < RTO_REVERSER_TIMEOUT) return

  playSound(isSelected ? "reverse_green.ogg" : "no_reverse_engine_1_and_2.ogg")
  rto.phase = "decel"
  rto.phaseStartTime = now
}

function handleDecelPhase(rto: RtoState, t: Telemetry, prevSpeed: number, now: number) {
  const isDecelerating = isBraking(t) && t.ias < prevSpeed
  if (!isDecelerating && now - rto.phaseStartTime < RTO_DECEL_TIMEOUT) return

  playSound(isDecelerating ? "decel.ogg" : "no_decel.ogg")
  rto.active = false
}

export async function callRto(rto: RtoState, t: Telemetry, prevSpeed: number, now: number) {
  if (!rto.active) return

  if (!t.onGround || t.ias < RTO_END_IAS) {
    Object.assign(rto, newRtoState())
  } else if (!(await isSoundPlaying())) {
    if (rto.phase === "reverse") handleReversePhase(rto, t, now)
    else handleDecelPhase(rto, t, prevSpeed, now)
  }
}
