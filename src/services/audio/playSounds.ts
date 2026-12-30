import { invoke } from "@tauri-apps/api/core"

import { delay } from "@/lib/utils"
import { getA300Variant } from "@/services/a300Variant"
import { useSettingsStore } from "@/store/settingsStore"

export interface PlaySoundOptions {
  pack?: string
  volume?: number
}

const INHIBITED_CARGO_SOUNDS = new Set([
  "cabin_landing.ogg",
  "cabin_secure.ogg",
  "cabin_takeoff.ogg",
  "cabin_not_secure.ogg"
])

export const playSound = async (filename: string, options?: PlaySoundOptions) => {
  try {
    if (getA300Variant() === "cargo" && INHIBITED_CARGO_SOUNDS.has(filename)) {
      console.log(`[PlaySounds] Sound inhibited in cargo mode: ${filename}`)
      return
    }
    const state = useSettingsStore.getState()
    const soundPack = options?.pack ?? state.soundPack
    const volume = options?.volume ?? state.soundVolume / 100
    await invoke("play_sound", {
      filename,
      pack: soundPack,
      volume
    })
  } catch (error) {
    console.error("[PlaySounds] Error playing sound via backend:", error)
  }
}

export const isSoundPlaying = async (): Promise<boolean> => {
  try {
    return await invoke<boolean>("is_audio_playing")
  } catch {
    return false
  }
}

const SOUND_POLL_INTERVAL_MS = 100

/** Resolves once the backend reports no sound is playing. */
export const waitForSoundFinished = async (): Promise<void> => {
  while (await isSoundPlaying()) await delay(SOUND_POLL_INTERVAL_MS)
}

// Waits for anything already playing, so the line is never cut off or talked over
export const playSoundAndWait = async (filename: string, options?: PlaySoundOptions): Promise<void> => {
  await waitForSoundFinished()
  await playSound(filename, options)
  await waitForSoundFinished()
}

/// Play a list of sound files back-to-back (silence-trimmed, gapless).
export const playSoundSequence = async (filenames: string[], options?: PlaySoundOptions) => {
  try {
    const state = useSettingsStore.getState()
    const soundPack = options?.pack ?? state.soundPack
    const volume = options?.volume ?? state.soundVolume / 100
    await invoke("play_sound_sequence", {
      files: filenames.map((f) => ({ filename: f, pack: soundPack })),
      volume
    })
  } catch (error) {
    console.error("[PlaySounds] Error playing sound sequence via backend:", error)
  }
}
