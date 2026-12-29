import { create } from "zustand"

/**
 * Dynamic telemetry payload — keys match the `SIM_VARS` array in useSimConnection.ts.
 * All values are numbers (booleans come through as floats from SimConnect).
 * Adding a new variable only requires adding an entry to `SIM_VARS` — no type changes needed.
 */
export type Telemetry = Record<string, number>

type ConnectionStatus = "disconnected" | "connecting" | "connected" | "error"

interface TelemetryStore {
  telemetry: Telemetry | null
  status: ConnectionStatus
  aircraftTitle: string | null

  setTelemetry: (data: Telemetry) => void
  setStatus: (status: ConnectionStatus) => void
  setAircraftTitle: (title: string | null) => void
}

export const useTelemetryStore = create<TelemetryStore>()((set) => ({
  telemetry: null,
  status: "disconnected",
  aircraftTitle: null,

  setTelemetry: (data) => set({ telemetry: data }),
  setStatus: (status) => set({ status }),
  setAircraftTitle: (title) => set({ aircraftTitle: title })
}))

const N1_IDLE_MAX = 15

export const isParked = ({ telemetry: t }: TelemetryStore) =>
  t !== null &&
  t.onGround > 0.5 &&
  t.engine1N1 < N1_IDLE_MAX &&
  t.engine2N1 < N1_IDLE_MAX &&
  t.mixture1 < 0.5 &&
  t.mixture2 < 0.5
