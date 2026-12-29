import { setLvar } from "@/api/simvarApi"

export async function setBrakeFan(on: boolean) {
  await setLvar(on ? 1 : 0, "INI_brake_fan_on", "brake fan")
}
