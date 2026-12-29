import { useEffect, useRef } from "react"

import { useTelemetryTick } from "@/hooks/useTelemetryTick"
import { playSound, playSoundSequence } from "@/services/audio/playSounds"
import { callDeviations, newDeviationState } from "@/services/callouts/deviations"
import { callLanding, newLandingState } from "@/services/callouts/landing"
import { callRto, newRtoState, startRto } from "@/services/callouts/rto"
import { postLandingCooldown } from "@/services/postLandingCooldown"
import { useGoAroundStore } from "@/store/goAroundStore"
import { usePassingAltitudeStore } from "@/store/passingAltitudeStore"
import { usePerformanceStore } from "@/store/performanceStore"
import { useRtoStore } from "@/store/rtoStore"
import { useTelemetryStore } from "@/store/telemetryStore"
import type { Telemetry } from "@/store/telemetryStore"

interface SpeedCalloutFlags {
  calledThrustSet: boolean
  called100: boolean
  called80: boolean
  calledVr: boolean
  calledV1: boolean
  vrInhibit: boolean
  v1Inhibit: boolean
}

interface AltitudeCalloutFlags {
  positiveClimb: boolean
  tenThousandClimb: boolean
  tenThousandDescent: boolean
  transitionAltitude: boolean
  transitionLevel: boolean
  above100mda: boolean
  above100dh: boolean
  minimum: boolean
  oneToGo: boolean
  gsalive: boolean
  onek: boolean
}

const newSpeedFlags = (): SpeedCalloutFlags => ({
  calledThrustSet: false,
  called100: false,
  called80: false,
  calledVr: false,
  calledV1: false,
  vrInhibit: true,
  v1Inhibit: true
})

const newAltitudeFlags = (): AltitudeCalloutFlags => ({
  positiveClimb: false,
  tenThousandClimb: false,
  tenThousandDescent: false,
  transitionAltitude: false,
  transitionLevel: false,
  above100mda: false,
  above100dh: false,
  minimum: false,
  oneToGo: false,
  gsalive: false,
  onek: false
})

const THRUST_SET_MARGIN = 1

// both engines use N1 in LVARS even if PW has active EPR var too
const getTakeoffThrustTarget = (t: Telemetry) => {
  // A300 TRP_MODE: 5 = TOGA, 6 = FLEX
  if (t.thrustRatingMode === 6) {
    // FLEX mode - use flex thrust if flex temp is set (>1)
    return (t.iniFlexTemperature ?? 0) > 1 ? (t.iniThrustFlexN1 ?? 0) : (t.iniThrustTogaN1 ?? 0)
  }
  // TOGA mode (5) or unknown mode
  return t.iniThrustTogaN1 ?? 0
}

const takeoffN1 = (t: Telemetry) => Math.min(t.engine1N1 ?? 0, t.engine2N1 ?? 0)

const crossedUp = (prev: number, curr: number, threshold: number) => prev < threshold && curr >= threshold

const crossedDown = (prev: number, curr: number, threshold: number) => prev > threshold && curr <= threshold

function rearmOnTransitions(sp: SpeedCalloutFlags, al: AltitudeCalloutFlags, t: Telemetry, p: Telemetry) {
  // Re-arm one-to-go when FCU altitude changes
  if (t.fcuAlt !== p.fcuAlt) {
    al.oneToGo = false
  }

  if (!t.onGround && p.onGround) {
    sp.called100 = false
    sp.vrInhibit = true
    sp.v1Inhibit = true
    al.positiveClimb = false
    al.tenThousandClimb = false
    al.transitionAltitude = false
    al.oneToGo = false
  }

  if (t.onGround && !p.onGround) {
    sp.called80 = false
    sp.vrInhibit = true
    sp.v1Inhibit = true
    al.tenThousandDescent = false
    al.transitionLevel = false
    al.oneToGo = false
    al.above100mda = false
    al.above100dh = false
    al.onek = false
    al.gsalive = false
  }
}

function callSpeeds(sp: SpeedCalloutFlags, t: Telemetry, p: Telemetry) {
  if (!t.onGround) return

  const v1 = t.v1 ?? 0
  const vr = t.vr ?? 0

  if (!sp.v1Inhibit && v1 > 0 && t.ias >= v1 && t.ias < v1 + 5 && !sp.calledV1) {
    sp.calledV1 = true
    sp.v1Inhibit = true
    if (vr > 0 && Math.abs(vr - v1) <= 1) {
      playSoundSequence(["v1.ogg", "rotate.ogg"])
      sp.calledVr = true
      sp.vrInhibit = true
    } else {
      playSound("v1.ogg")
    }
  }

  if (!sp.vrInhibit && vr > 0 && t.ias >= vr && t.ias < vr + 5 && !sp.calledVr && sp.calledV1) {
    playSound("rotate.ogg")
    sp.calledVr = true
    sp.vrInhibit = true
  }

  if (crossedUp(p.ias, t.ias, 100) && !sp.called100) {
    playSound("100_knots.ogg")
    sp.called100 = true
  }

  if (crossedDown(p.ias, t.ias, 80) && !sp.called80) {
    playSound("80_knots.ogg")
    sp.called80 = true
    postLandingCooldown.start()
  }

  const target = getTakeoffThrustTarget(t)
  const thrustSet = crossedUp(takeoffN1(p), takeoffN1(t), target - THRUST_SET_MARGIN)
  if (t.ias < 80 && target > 0 && thrustSet && !sp.calledThrustSet) {
    playSound("thrust_set.ogg")
    sp.calledThrustSet = true
  }
}

function callMinimums(al: AltitudeCalloutFlags, t: Telemetry) {
  const mda = t.mda ?? 0
  const dh = t.dh ?? 0

  // The MDA only counts while no DH is set
  if (mda > 0 && dh === 0) {
    if (t.alt <= mda + 100 && !al.above100mda) {
      playSound("100_above.ogg")
      al.above100mda = true
    }
    if (t.alt <= mda && !al.minimum) {
      playSound("minimum.ogg")
      al.minimum = true
    }
  }

  if (dh > 0 && t.radioAlt <= dh + 100 && !al.above100dh) {
    playSound("100_above.ogg")
    al.above100dh = true
  }
}

function callAltitudes(al: AltitudeCalloutFlags, t: Telemetry, p: Telemetry) {
  if (t.onGround) return

  const climbing = t.vs > 100
  const descending = t.vs < -100
  const fcuAlt = t.fcuAlt ?? 0
  const { transitionAltitude } = t
  const { transitionLevel } = usePerformanceStore.getState().landing

  if (t.vs > 120 && t.radioAlt > 50 && !al.positiveClimb) {
    playSound("positive_climb.ogg")
    al.positiveClimb = true
  }

  if (t.vs < -500 && t.radioAlt <= 1000 && t.landingGear === 1 && !al.onek) {
    playSound("1000.ogg")
    al.onek = true
  }

  if (climbing && !al.tenThousandClimb && crossedUp(p.alt, t.alt, 10000)) {
    playSound(transitionAltitude < 10000 ? "fl_100.ogg" : "ten_thousand.ogg")
    al.tenThousandClimb = true
  }

  if (descending && !al.tenThousandDescent && crossedDown(p.alt, t.alt, 10000)) {
    playSound(transitionLevel < 10000 ? "fl_100.ogg" : "ten_thousand.ogg")
    al.tenThousandDescent = true
  }

  if (t.glideDeviation < 2 && t.glideValid && !al.gsalive) {
    playSound("gs_alive.ogg")
    al.gsalive = true
  }

  const oneToGo =
    (climbing && crossedUp(p.alt, t.alt, fcuAlt - 1000)) || (descending && crossedDown(p.alt, t.alt, fcuAlt + 1000))
  if (!al.oneToGo && fcuAlt > 0 && oneToGo) {
    playSound("one_to_go.ogg")
    al.oneToGo = true
  }

  callMinimums(al, t)

  // Both calls prompt an altimeter change, so they are skipped once it is made
  const onStandard = t.baroMode === 1

  if (
    climbing &&
    !onStandard &&
    !al.transitionAltitude &&
    transitionAltitude > 0 &&
    crossedUp(p.alt, t.alt, transitionAltitude)
  ) {
    playSound("transiton_altitude.ogg")
    al.transitionAltitude = true
  }

  if (
    descending &&
    onStandard &&
    !al.transitionLevel &&
    transitionLevel > 0 &&
    crossedDown(p.alt, t.alt, transitionLevel)
  ) {
    playSound("transiton_level.ogg")
    al.transitionLevel = true
  }
}

function callPassingAltitude(t: Telemetry) {
  const store = usePassingAltitudeStore.getState()
  if (store.targetAltitude === null || store.hasCalled) return

  // Pressure altitude too, because the indicated one jumps when standard is set
  if (t.alt >= store.targetAltitude || t.pAlt >= store.targetAltitude) {
    playSound("now_at.ogg")
    store.markCalled()
    setTimeout(() => store.reset(), 500)
  }
}

function rearmAtTaxiSpeed(sp: SpeedCalloutFlags, t: Telemetry) {
  if (!t.onGround || t.ias >= 30) return
  sp.calledThrustSet = false
  sp.calledV1 = false
  sp.calledVr = false
  sp.called100 = false
  sp.vrInhibit = false
  sp.v1Inhibit = false
  usePassingAltitudeStore.getState().reset()
}

export function useCallouts() {
  const speed = useRef(newSpeedFlags())
  const altitude = useRef(newAltitudeFlags())
  const landing = useRef(newLandingState())
  const rto = useRef(newRtoState())
  const deviations = useRef(newDeviationState())
  const prev = useRef<Telemetry | null>(null)

  // Re-arm positive-climb callout on go-around
  const goAroundCount = useRef(useGoAroundStore.getState().count)
  useEffect(() => {
    return useGoAroundStore.subscribe((s) => {
      if (s.count !== goAroundCount.current) {
        goAroundCount.current = s.count
        altitude.current.positiveClimb = false
        deviations.current.inhibited = true
      }
    })
  }, [])

  const rtoCount = useRef(useRtoStore.getState().count)
  useEffect(() => {
    return useRtoStore.subscribe((s) => {
      if (s.count === rtoCount.current) return
      rtoCount.current = s.count
      startRto(rto.current, useTelemetryStore.getState().telemetry)
    })
  }, [])

  const tick = async () => {
    const t = useTelemetryStore.getState().telemetry
    if (!t) {
      // Sim closed: the next flight starts fresh
      prev.current = null
      speed.current = newSpeedFlags()
      altitude.current = newAltitudeFlags()
      landing.current = newLandingState()
      rto.current = newRtoState()
      deviations.current = newDeviationState()
      return
    }
    if (t.isSlewActive) return

    // An app opened in flight missed the takeoff, so there is no positive climb to call
    if (!prev.current && !t.onGround) altitude.current.positiveClimb = true

    // Seeded from live telemetry, so an app opened in flight doesn't see an edge from zero
    const p = prev.current ?? t
    const now = Date.now()

    rearmOnTransitions(speed.current, altitude.current, t, p)
    callSpeeds(speed.current, t, p)
    callAltitudes(altitude.current, t, p)
    callPassingAltitude(t)
    rearmAtTaxiSpeed(speed.current, t)

    await callDeviations(deviations.current, t, now)
    await callRto(rto.current, t, p.ias, now)
    await callLanding(landing.current, t, now)

    prev.current = t
  }

  useTelemetryTick(tick)
}
