// a default import, so plain Node (local recording checks) can load this file too
import electron from 'electron'
import { isAbsolute, join } from 'node:path'
import { existsSync, readFileSync, renameSync, rmSync } from 'node:fs'

/** One profile folder however Faisselle is started (dev, packaged): ~/Library/Application Support/Faisselle. YOGURT_USER_DATA uses a separate one (tests) */
export const userDataDir = (): string => process.env.YOGURT_USER_DATA ?? join(electron.app.getPath('appData'), 'Faisselle')

/**
 * Faisselle was called Yogurt: its meetings, notes, recordings and models were in the Yogurt folder. At the first
 * launch under the new name that folder becomes Faisselle's (moved, not copied: the models alone are gigabytes). A
 * Faisselle folder that holds no meetings yet (only what Electron made at a launch) gives way to it.
 */
export function migrateProfile(appData: string, o: { now?: string; old?: string } = {}): 'moved' | 'none' {
  const now = join(appData, o.now ?? 'Faisselle'), old = join(appData, o.old ?? 'Yogurt')
  const db = (dir: string) => existsSync(join(dir, 'yogurt.db'))
  if (!db(old) || db(now)) return 'none'
  if (existsSync(now)) rmSync(now, { recursive: true, force: true })
  renameSync(old, now)
  return 'moved'
}

/**
 * Where the downloaded models live (5 to 12 GB): YOGURT_MODELS_DIR, else the folder the Windows installer asked for
 * (build/installer.nsh writes it to models-dir.txt, UTF-16 with a byte-order mark), else <profile>/models.
 * Settings, meetings and logs stay in the profile either way.
 */
export const modelsFolder = (): string => {
  const env = process.env.YOGURT_MODELS_DIR
  if (env && isAbsolute(env)) return env
  try {
    const raw = readFileSync(join(userDataDir(), 'models-dir.txt'))
    const text = raw[0] === 0xff && raw[1] === 0xfe ? raw.subarray(2).toString('utf16le') : raw.toString('utf8')
    const chosen = text.trim()
    if (chosen && isAbsolute(chosen)) return chosen
  } catch { /* no folder chosen */ }
  return join(userDataDir(), 'models')
}

/** Test mode: stand-ins for everything that needs a model, the microphone or a calendar */
export const isFake = (): boolean => process.env.YOGURT_FAKE === '1'

/**
 * A preview (preview.ts): test mode beside the Faisselle that is really in use. What the two would share is left
 * alone: no shortcut is taken from it, the keychain is not asked, and nothing is uploaded.
 */
export const isPreview = (): boolean => process.env.YOGURT_PREVIEW === '1'
