import { app } from 'electron'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

const PROFILES_SCHEMA = lazyZodSchema(() =>
  z.record(z.string(), z.array(z.object({ dir: z.string().min(1), name: z.string() })))
)

export type RememberedProfile = { dir: string; name: string }

let writeChain: Promise<void> = Promise.resolve()

function cachePath(): string {
  return join(app.getPath('userData'), 'external-browser-profiles.json')
}

async function load(): Promise<Record<string, RememberedProfile[]>> {
  try {
    return PROFILES_SCHEMA.parse(JSON.parse(await readFile(cachePath(), 'utf8')))
  } catch {
    return {}
  }
}

export async function readRememberedProfiles(browserKey: string): Promise<RememberedProfile[]> {
  return (await load())[browserKey] ?? []
}

/** Best effort: a failed write must not hide the profiles just read. */
export function rememberProfiles(
  browserKey: string,
  profiles: readonly RememberedProfile[]
): Promise<void> {
  writeChain = writeChain
    .then(async () => {
      const stored = await load()
      if (JSON.stringify(stored[browserKey]) === JSON.stringify(profiles)) {
        return
      }
      const path = cachePath()
      await writeFile(
        `${path}.tmp`,
        JSON.stringify({ ...stored, [browserKey]: profiles }, null, 2),
        'utf8'
      )
      await rename(`${path}.tmp`, path)
    })
    .catch((error: unknown) => {
      console.warn('[external-browser] could not remember browser profiles:', error)
    })
  return writeChain
}
