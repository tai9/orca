import { app } from 'electron'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ExternalBrowserFolderRule } from '../../../../shared/shell/external-browser/external-browser-types'

// Kept outside the Repo record so this fork-only feature never touches upstream persistence.
type ChoicesFile = { version: 2; byFolder: Record<string, string> }

let cache: ChoicesFile | null = null
let writeChain: Promise<void> = Promise.resolve()

function choicesPath(): string {
  return join(app.getPath('userData'), 'external-browser-choices.json')
}

export function normalizeFolder(folder: string): string {
  const trimmed = folder.trim()
  return trimmed.length > 1 ? trimmed.replace(/[\\/]+$/, '') : trimmed
}

function parentFolder(folder: string): string | null {
  const index = Math.max(folder.lastIndexOf('/'), folder.lastIndexOf('\\'))
  if (index <= 0) {
    return index === 0 && folder.length > 1 ? folder.slice(0, 1) : null
  }
  return folder.slice(0, index)
}

async function load(): Promise<ChoicesFile> {
  if (cache) {
    return cache
  }
  const byFolder: Record<string, string> = {}
  try {
    const parsed: unknown = JSON.parse(await readFile(choicesPath(), 'utf8'))
    const stored =
      typeof parsed === 'object' && parsed !== null && 'byFolder' in parsed ? parsed.byFolder : null
    if (typeof stored === 'object' && stored !== null) {
      for (const [folder, target] of Object.entries(stored)) {
        if (typeof target === 'string') {
          byFolder[folder] = target
        }
      }
    }
  } catch {
    // First run or unreadable file: start empty.
  }
  cache = { version: 2, byFolder }
  return cache
}

/** The rule of the folder itself, else of its nearest ancestor that has one. */
export async function findFolderExternalBrowserRule(
  folder: string
): Promise<ExternalBrowserFolderRule | null> {
  const { byFolder } = await load()
  let current: string | null = normalizeFolder(folder)
  while (current) {
    const targetId = byFolder[current]
    if (targetId) {
      return { folder: current, targetId }
    }
    current = parentFolder(current)
  }
  return null
}

export async function listFolderExternalBrowserRules(): Promise<ExternalBrowserFolderRule[]> {
  const { byFolder } = await load()
  return Object.entries(byFolder)
    .map(([folder, targetId]) => ({ folder, targetId }))
    .sort((a, b) => a.folder.localeCompare(b.folder))
}

export async function setFolderExternalBrowserRule(
  folder: string,
  targetId: string | null
): Promise<void> {
  const file = await load()
  const key = normalizeFolder(folder)
  if (targetId) {
    file.byFolder[key] = targetId
  } else {
    delete file.byFolder[key]
  }
  const snapshot = JSON.stringify(file, null, 2)
  writeChain = writeChain
    .catch(() => undefined)
    .then(async () => {
      const path = choicesPath()
      await mkdir(dirname(path), { recursive: true })
      const temp = `${path}.tmp`
      await writeFile(temp, snapshot, 'utf8')
      await rename(temp, path)
    })
  await writeChain
}
