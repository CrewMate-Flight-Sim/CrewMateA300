import type { Telemetry } from "@/store/telemetryStore"

export const isReverseSelected = (t: Telemetry) => t.engine1Reverse > 0.1 || t.engine2Reverse > 0.1

export const isBraking = (t: Telemetry) => t.brakeLeftPosition > 0.1 || t.brakeRightPosition > 0.1
