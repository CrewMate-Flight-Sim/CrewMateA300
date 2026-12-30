import beforeStartP1 from "@/data/checklists/1a_before_start_to_the_line.json"
import beforeStartP2 from "@/data/checklists/1b_before_start_below_the_line.json"
import afterStart from "@/data/checklists/2_after_start.json"
import beforeTakeoffP1 from "@/data/checklists/3a_before_takeoff_to_the_line.json"
import beforeTakeoffP2 from "@/data/checklists/3b_before_takeoff_below_the_line.json"
import afterTakeoffP1 from "@/data/checklists/4a_climb_to_the_line.json"
import afterTakeoffP2 from "@/data/checklists/4b_climb_below_the_line.json"
import approach from "@/data/checklists/5_approach.json"
import landing from "@/data/checklists/6_landing.json"
import afterLanding from "@/data/checklists/7_after_landing.json"
import parking from "@/data/checklists/8_parking.json"
import secure from "@/data/checklists/9_secure.json"
import type { Checklist } from "@/types/checklist"

export const ALL_CHECKLISTS: Checklist[] = [
  beforeStartP1,
  beforeStartP2,
  afterStart,
  beforeTakeoffP1,
  beforeTakeoffP2,
  afterTakeoffP1,
  afterTakeoffP2,
  approach,
  landing,
  afterLanding,
  parking,
  secure
] as Checklist[]

export function getChecklistById(id: string): Checklist | undefined {
  return ALL_CHECKLISTS.find((c) => c.id === id)
}
