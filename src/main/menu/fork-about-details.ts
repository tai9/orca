import { stat } from 'node:fs/promises'
import { app } from 'electron'
import { translateMain } from '../i18n/main-i18n'
import { isForkBuild } from '../updater/fork-self-update'

const FORK_REPO = 'tai9/orca'

let installedAt: Date | null = null

/** Reads when this fork build was installed; false when About has nothing new to show. */
export async function loadForkInstallDate(): Promise<boolean> {
  if (!isForkBuild() || installedAt) {
    return false
  }
  try {
    // Installing copies the app, which keeps its modified time but sets a new change time.
    installedAt = (await stat(app.getAppPath())).ctime
    return true
  } catch {
    return false
  }
}

/** Which fork build this is and when it was installed; null in official and dev builds. */
export function forkAboutDetails(): { build: string; lines: string[] } | null {
  if (!isForkBuild()) {
    return null
  }
  const lines = [translateMain('native.about.fork.source', 'Fork: {{repo}}', { repo: FORK_REPO })]
  if (installedAt) {
    const date = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(installedAt)
    lines.push(translateMain('native.about.fork.updated', 'Updated: {{date}}', { date }))
  }
  return { build: ORCA_BUILD_COMMIT.slice(0, 9), lines }
}
