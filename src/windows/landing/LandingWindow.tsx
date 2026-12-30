import { emit } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { useEffect, useRef, useState } from "react"

import { NumberInput } from "@/components/NumberInput"
import { PlanField } from "@/components/PlanField"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { useCloseOnEscape } from "@/hooks/useCloseOnEscape"
import { usePerformanceStore } from "@/store/performanceStore"

const FEET_FIELDS = {
  transitionLevel: { label: "Transition level", min: 3000, max: 22000, step: 500 },
  missedAltitude: { label: "Go-around", min: 1000, max: 20000, step: 100 }
} as const

type FeetField = keyof typeof FEET_FIELDS

const FEET_FIELD_NAMES = Object.keys(FEET_FIELDS) as FeetField[]

// 6000 becomes "FL060"
const formatFlightLevel = (feet: number) =>
  `FL${Math.floor(feet / 100)
    .toString()
    .padStart(3, "0")}`

export function LandingWindow() {
  const { landing, setLandingData } = usePerformanceStore()
  const [editing, setEditing] = useState<FeetField | null>(null)
  const fieldsRef = useRef<HTMLDivElement>(null)

  useCloseOnEscape()

  useEffect(() => {
    getCurrentWindow()
      .show()
      .catch(() => {})
  }, [])

  // React's onWheel is passive and can't stop the browser's own number input scrolling
  useEffect(() => {
    const grid = fieldsRef.current
    if (!grid) return
    const handler = (e: WheelEvent) => e.preventDefault()
    grid.addEventListener("wheel", handler, { passive: false })
    return () => grid.removeEventListener("wheel", handler)
  }, [])

  const handleChange = (name: string, value: string | number) => {
    setLandingData({ [name]: value } as Partial<typeof landing>)
    emit("landing-updated", { ...landing, [name]: value })
  }

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    handleChange(e.target.name, e.target.value)
  }

  // Rounds too, so a typed 3550 steps to 3500 or 3600
  const handleWheel = (field: FeetField, deltaY: number) => {
    const { min, max, step } = FEET_FIELDS[field]
    const next = Math.round((landing[field] + (deltaY > 0 ? -step : step)) / step) * step
    handleChange(field, Math.max(min, Math.min(max, next)))
  }

  // A half-typed altitude is not a mistake yet
  const isInvalid = (field: FeetField) => {
    const { min, max } = FEET_FIELDS[field]
    return landing[field] > max || (editing !== field && landing[field] < min)
  }

  const getWarning = () => {
    const field = FEET_FIELD_NAMES.find(isInvalid)
    if (!field) return ""
    const { label, min, max } = FEET_FIELDS[field]
    return `${label}: expected ${min} to ${max} ft.`
  }

  const renderFeetInput = (field: FeetField) => (
    <Input
      type="number"
      id={field}
      name={field}
      min={FEET_FIELDS[field].min}
      max={FEET_FIELDS[field].max}
      value={landing[field] || ""}
      onChange={(e) => handleChange(field, Number(e.target.value))}
      onFocus={() => setEditing(field)}
      onBlur={() => setEditing(null)}
      onWheel={(e) => handleWheel(field, e.deltaY)}
      aria-invalid={isInvalid(field)}
      aria-describedby="feet-warning"
      className="font-semibold tabular-nums"
      placeholder="–"
    />
  )

  return (
    <main className="flex h-screen flex-col gap-2.5 bg-background p-3.5 text-foreground">
      <div ref={fieldsRef} className="grid grid-cols-3 gap-x-2 gap-y-2.5">
        <PlanField
          id="transitionLevel"
          label={landing.transitionLevel ? `TL (${formatFlightLevel(landing.transitionLevel)})` : "TL"}
          hint="Transition level, in feet."
        >
          {renderFeetInput("transitionLevel")}
        </PlanField>

        <PlanField id="landingElevation" label="Elevation (ft)">
          <NumberInput
            id="landingElevation"
            name="landingElevation"
            value={landing.landingElevation}
            onValueChange={(value) => handleChange("landingElevation", value)}
            className="font-semibold tabular-nums"
          />
        </PlanField>

        <PlanField id="missedAltitude" label="Go-around (ft)">
          {renderFeetInput("missedAltitude")}
        </PlanField>

        <PlanField
          id="antiIce"
          label="Anti ice"
          hint="With ENG or ENG+WING, the After Landing flow leaves the flaps down."
        >
          <NativeSelect id="antiIce" name="antiIce" value={landing.antiIce} onChange={handleSelectChange}>
            <option value="off">OFF</option>
            <option value="oneng">ENG</option>
            <option value="onengwing">ENG+WING</option>
          </NativeSelect>
        </PlanField>

        <PlanField id="apuStart" label="APU" hint="With Auto, the FO starts the APU in the After Landing flow.">
          <NativeSelect id="apuStart" name="apuStart" value={landing.apuStart} onChange={handleSelectChange}>
            <option value="auto">Auto</option>
            <option value="manual">Manual</option>
          </NativeSelect>
        </PlanField>

        <PlanField id="autoBrake" label="Autobrake" hint="The FO sets it after arming the ground spoilers.">
          <NativeSelect id="autoBrake" name="autoBrake" value={landing.autoBrake} onChange={handleSelectChange}>
            <option value="off">OFF</option>
            <option value="low">LOW</option>
            <option value="mid">MID</option>
            <option value="max">MAX</option>
          </NativeSelect>
        </PlanField>

        <PlanField id="apprNavMode" label="Approach Nav">
          <NativeSelect id="apprNavMode" name="apprNavMode" value={landing.apprNavMode} onChange={handleSelectChange}>
            <option value="vor">VOR</option>
            <option value="nav">NAV</option>
            <option value="ils">ILS</option>
          </NativeSelect>
        </PlanField>
      </div>

      <p id="feet-warning" aria-live="polite" className="h-4 text-[13px] leading-4 text-danger">
        {getWarning()}
      </p>

      <Button onClick={() => getCurrentWindow().close()} className="mt-auto w-full">
        Close
      </Button>
    </main>
  )
}
