import { emit } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { useEffect } from "react"

import { InfoHint } from "@/components/InfoHint"
import { NumberInput } from "@/components/NumberInput"
import { PlanField } from "@/components/PlanField"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { NativeSelect } from "@/components/ui/native-select"
import { useCloseOnEscape } from "@/hooks/useCloseOnEscape"
import { usePerformanceStore } from "@/store/performanceStore"

const TRIM_MIN = -2
const TRIM_MAX = 3

export function TakeoffWindow() {
  const { takeoff, setTakeoffData } = usePerformanceStore()

  useCloseOnEscape()

  useEffect(() => {
    getCurrentWindow()
      .show()
      .catch(() => {})
  }, [])

  const handleChange = (name: string, value: string | number | boolean) => {
    setTakeoffData({ [name]: value } as Partial<typeof takeoff>)
    emit("takeoff-updated", { ...takeoff, [name]: value })
  }

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    handleChange(e.target.name, e.target.value)
  }

  const trimInvalid = takeoff.trim < TRIM_MIN || takeoff.trim > TRIM_MAX

  return (
    <main className="flex h-screen flex-col gap-2.5 bg-background p-3.5 text-foreground">
      <div className="grid grid-cols-2 gap-2.5">
        <PlanField
          id="trim"
          label="Trim"
          hint="Enter UP trim as a positive number and DN trim as a negative one, like -0.5."
        >
          <NumberInput
            id="trim"
            name="trim"
            min={TRIM_MIN}
            max={TRIM_MAX}
            step={0.1}
            value={takeoff.trim}
            onValueChange={(value) => handleChange("trim", value)}
            aria-invalid={trimInvalid}
            aria-describedby="trim-warning"
            className="font-semibold tabular-nums"
          />
        </PlanField>

        <PlanField id="flaps" label="Flaps" hint="Shown as slats/flaps.">
          <NativeSelect id="flaps" name="flaps" value={takeoff.flaps} onChange={handleSelectChange}>
            <option value="1">15/0</option>
            <option value="2">15/15</option>
            <option value="3">15/20</option>
          </NativeSelect>
        </PlanField>

        <PlanField id="packs" label="Packs">
          <NativeSelect id="packs" name="packs" value={takeoff.packs} onChange={handleSelectChange}>
            <option value="on">ON</option>
            <option value="off">OFF</option>
            <option value="apu">APU</option>
          </NativeSelect>
        </PlanField>

        <PlanField
          id="antiIce"
          label="Anti ice"
          hint="With ENG or ENG+WING, the After Start flow does not set the flaps. Ask for them when you need them."
        >
          <NativeSelect id="antiIce" name="antiIce" value={takeoff.antiIce} onChange={handleSelectChange}>
            <option value="off">OFF</option>
            <option value="oneng">ENG</option>
            <option value="onengwing">ENG+WING</option>
          </NativeSelect>
        </PlanField>
      </div>

      <div className="flex h-6 items-center">
        <Checkbox id="fms" checked={takeoff.fms} onCheckedChange={(checked) => handleChange("fms", checked === true)} />
        <Label htmlFor="fms" className="cursor-pointer py-1 pl-2 pr-1 font-normal">
          Arm NAV/PROF
        </Label>
        <InfoHint
          label="Arm NAV/PROF"
          text="Select it if you are flying an RNAV SID. Deselect it for a vectored departure."
        />
      </div>

      <p id="trim-warning" aria-live="polite" className="h-4 text-[13px] leading-4 text-danger">
        {trimInvalid && `Check the trim: expected ${TRIM_MIN} to ${TRIM_MAX}.`}
      </p>

      <Button onClick={() => getCurrentWindow().close()} className="mt-auto w-full">
        Close
      </Button>
    </main>
  )
}
