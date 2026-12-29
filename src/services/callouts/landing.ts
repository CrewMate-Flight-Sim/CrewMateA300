import { playSound, isSoundPlaying } from "@/services/audio/playSounds"
import { isBraking, isReverseSelected } from "@/services/callouts/indications"
import { usePassingAltitudeStore } from "@/store/passingAltitudeStore"
import type { Telemetry } from "@/store/telemetryStore"

type LandingPhase = "idle" | "spoilers" | "reverser" | "decel"

interface LandingSequenceState {
  wasAirborne: boolean
  phase: LandingPhase
  phaseStartTime: number | null
  done: boolean
}

const SPOILER_TIMEOUT = 3000
const REVERSER_TIMEOUT = 3000
const DECEL_TIMEOUT = 10000

export const newLandingState = (): LandingSequenceState => ({
  wasAirborne: false,
  phase: "idle",
  phaseStartTime: null,
  done: false
})

const advancePhase = (ls: LandingSequenceState, next: LandingPhase, now: number) => {
  ls.phase = next
  ls.phaseStartTime = now
}

const completeLanding = (ls: LandingSequenceState) => {
  ls.phase = "idle"
  ls.phaseStartTime = null
  ls.done = true
}

const resetLanding = (ls: LandingSequenceState) => {
  ls.phase = "idle"
  ls.phaseStartTime = null
  ls.done = false
}

function handleSpoilersPhase(ls: LandingSequenceState, t: Telemetry, elapsed: number, now: number) {
  if (t.spoilersHandlePosition > 0.1) {
    playSound("spoilers.ogg")
    advancePhase(ls, "reverser", now)
  } else if (elapsed >= SPOILER_TIMEOUT) {
    playSound("no_spoilers.ogg")
    advancePhase(ls, "reverser", now)
  }
}

function handleReverserPhase(ls: LandingSequenceState, t: Telemetry, elapsed: number, now: number) {
  if (isReverseSelected(t)) {
    playSound("reverse_green.ogg")
    advancePhase(ls, "decel", now)
  } else if (elapsed >= REVERSER_TIMEOUT) {
    playSound("no_reverse_engine_1_and_2.ogg")
    advancePhase(ls, "decel", now)
  }
}

function handleDecelPhase(ls: LandingSequenceState, t: Telemetry, elapsed: number) {
  if (isBraking(t) && t.ias > 40) {
    playSound("decel.ogg")
    completeLanding(ls)
  } else if (elapsed >= DECEL_TIMEOUT) {
    playSound("no_decel.ogg")
    completeLanding(ls)
  }
}

const PHASE_HANDLERS: Record<
  LandingPhase,
  (ls: LandingSequenceState, t: Telemetry, elapsed: number, now: number) => void
> = {
  idle: () => {},
  spoilers: handleSpoilersPhase,
  reverser: handleReverserPhase,
  decel: handleDecelPhase
}

function updateLandingArming(ls: LandingSequenceState, t: Telemetry, now: number) {
  // Height rather than a climb, so a flight started on approach still arms; a bounce stays below 100 ft
  if (!t.onGround && t.radioAlt > 100) {
    ls.wasAirborne = true
  }

  if (t.onGround && ls.wasAirborne && ls.phase === "idle" && !ls.done) {
    advancePhase(ls, "spoilers", now)
    ls.wasAirborne = false
  }

  // Reset on sustained climb-away
  if (!t.onGround && t.vs > 500) {
    // Only reset passing altitude on actual go-around (landing sequence was active)
    if (ls.phase !== "idle" || ls.done) {
      usePassingAltitudeStore.getState().reset()
    }
    resetLanding(ls)
    ls.wasAirborne = false
  }

  // Reset on taxi
  if (t.onGround && t.ias < 30) {
    resetLanding(ls)
  }
}

export async function callLanding(ls: LandingSequenceState, t: Telemetry, now: number) {
  updateLandingArming(ls, t, now)

  // Waits for the previous call to finish so the sequence never overlaps
  if (ls.phase === "idle" || (await isSoundPlaying())) return

  const elapsed = ls.phaseStartTime ? now - ls.phaseStartTime : 0
  PHASE_HANDLERS[ls.phase](ls, t, elapsed, now)
}
