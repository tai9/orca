import { statSync } from 'node:fs'
import { app } from 'electron'
import { translateMain } from '../i18n/main-i18n'
import { isForkBuild } from '../updater/fork-self-update'

const FORK_REPO = 'tai9/orca'

/** Which fork build this is and when it was installed; null in official and dev builds. */
export function forkAboutDetails(): { build: string; lines: string[] } | null {
  if (!isForkBuild()) {
    return null
  }
  const lines = [translateMain('native.about.fork.source', 'Fork: {{repo}}', { repo: FORK_REPO })]
  try {
    // Installing copies the app, which keeps its modified time but sets a new change time.
    const updatedAt = statSync(app.getAppPath()).ctime
    const date = new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(updatedAt)
    lines.push(translateMain('native.about.fork.updated', 'Updated: {{date}}', { date }))
  } catch {
    // The panel still names the build.
  }
  return { build: ORCA_BUILD_COMMIT.slice(0, 9), lines }
}
