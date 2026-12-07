import { access, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ExternalBrowserTarget } from '../../../../shared/shell/external-browser/external-browser-types'

type ChromiumBrowser = { key: string; appName: string; dataDir: string }

// macOS only: Chromium-family browsers accept --profile-directory, so each profile is a target.
const CHROMIUM_BROWSERS: readonly ChromiumBrowser[] = [
  { key: 'brave', appName: 'Brave Browser', dataDir: 'BraveSoftware/Brave-Browser' },
  { key: 'chrome', appName: 'Google Chrome', dataDir: 'Google/Chrome' },
  { key: 'edge', appName: 'Microsoft Edge', dataDir: 'Microsoft Edge' },
  { key: 'chromium', appName: 'Chromium', dataDir: 'Chromium' },
  { key: 'vivaldi', appName: 'Vivaldi', dataDir: 'Vivaldi' }
]

const PROFILELESS_APPS: readonly string[] = ['Safari', 'Firefox', 'Arc', 'Zen']

export type ResolvedExternalBrowserTarget = ExternalBrowserTarget & {
  appName: string
  profileDir?: string
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function appInstalled(appName: string): Promise<boolean> {
  const candidates = [
    `/Applications/${appName}.app`,
    join(homedir(), 'Applications', `${appName}.app`),
    `/System/Applications/${appName}.app`,
    `/System/Volumes/Preboot/Cryptexes/App/System/Applications/${appName}.app`
  ]
  return (await Promise.all(candidates.map(exists))).some(Boolean)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function profileName(entry: unknown, dir: string): string {
  const name = isRecord(entry) ? entry.name : undefined
  return typeof name === 'string' && name.trim() ? name : dir
}

async function readChromiumProfiles(
  browser: ChromiumBrowser
): Promise<ResolvedExternalBrowserTarget[]> {
  const localStatePath = join(
    homedir(),
    'Library',
    'Application Support',
    browser.dataDir,
    'Local State'
  )
  try {
    const parsed: unknown = JSON.parse(await readFile(localStatePath, 'utf8'))
    const profile = isRecord(parsed) && isRecord(parsed.profile) ? parsed.profile : {}
    const cache = isRecord(profile.info_cache) ? profile.info_cache : {}
    const order = Array.isArray(profile.profiles_order)
      ? profile.profiles_order.filter(
          (dir): dir is string => typeof dir === 'string' && dir in cache
        )
      : []
    const dirs = [...order, ...Object.keys(cache).filter((dir) => !order.includes(dir))]
    return dirs.map((dir) => ({
      id: `chromium:${browser.key}:${dir}`,
      browserName: browser.appName,
      profileName: profileName(cache[dir], dir),
      appName: browser.appName,
      profileDir: dir
    }))
  } catch {
    return [
      { id: `app:${browser.appName}`, browserName: browser.appName, appName: browser.appName }
    ]
  }
}

export async function listExternalBrowserTargets(): Promise<ResolvedExternalBrowserTarget[]> {
  if (process.platform !== 'darwin') {
    return []
  }
  const [chromiumInstalled, plainInstalled] = await Promise.all([
    Promise.all(CHROMIUM_BROWSERS.map((browser) => appInstalled(browser.appName))),
    Promise.all(PROFILELESS_APPS.map(appInstalled))
  ])
  const chromium = await Promise.all(
    CHROMIUM_BROWSERS.filter((_, index) => chromiumInstalled[index]).map(readChromiumProfiles)
  )
  const plain = PROFILELESS_APPS.filter((_, index) => plainInstalled[index]).map((appName) => ({
    id: `app:${appName}`,
    browserName: appName,
    appName
  }))
  return [...chromium.flat(), ...plain]
}

export async function findExternalBrowserTarget(
  id: string
): Promise<ResolvedExternalBrowserTarget | null> {
  return (await listExternalBrowserTargets()).find((target) => target.id === id) ?? null
}

export function externalBrowserTargetLabel(target: ExternalBrowserTarget): string {
  return target.profileName ? `${target.browserName} — ${target.profileName}` : target.browserName
}
