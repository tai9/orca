import { access, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isSafeBrowserProfileDirectory } from '../../../browser/cookies/sources/browser-cookie-source-profiles'
import {
  readRememberedProfiles,
  rememberProfiles,
  type RememberedProfile
} from './external-browser-profile-cache'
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

function isAccessDenied(error: unknown): boolean {
  return isRecord(error) && (error.code === 'EPERM' || error.code === 'EACCES')
}

function profileTarget(
  browser: ChromiumBrowser,
  { dir, name }: RememberedProfile
): ResolvedExternalBrowserTarget {
  return {
    id: `chromium:${browser.key}:${dir}`,
    browserName: browser.appName,
    profileName: name,
    appName: browser.appName,
    profileDir: dir
  }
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
    const profiles = dirs.map((dir) => ({ dir, name: profileName(cache[dir], dir) }))
    await rememberProfiles(browser.key, profiles)
    return profiles.map((entry) => profileTarget(browser, entry))
  } catch (error) {
    const plain = {
      id: `app:${browser.appName}`,
      browserName: browser.appName,
      appName: browser.appName
    }
    if (!isAccessDenied(error)) {
      return [plain]
    }
    // Why: macOS drops an ad-hoc signed build's privacy grants on every update.
    const remembered = await readRememberedProfiles(browser.key)
    return remembered.length > 0
      ? remembered.map((entry) => profileTarget(browser, entry))
      : [{ ...plain, profilesBlocked: true }]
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

/** Resolves a remembered id; a profile whose browser is unreadable still launches by its directory. */
export function resolveSavedTarget(
  id: string,
  targets: readonly ResolvedExternalBrowserTarget[]
): ResolvedExternalBrowserTarget | null {
  const listed = targets.find((target) => target.id === id)
  if (listed) {
    return listed
  }
  const [, key, dir] = /^chromium:([^:]+):(.+)$/.exec(id) ?? []
  const browser = CHROMIUM_BROWSERS.find((entry) => entry.key === key)
  const blocked = targets.some(
    (target) => target.profilesBlocked && target.appName === browser?.appName
  )
  return browser && blocked && isSafeBrowserProfileDirectory(dir)
    ? profileTarget(browser, { dir, name: dir })
    : null
}

export async function findExternalBrowserTarget(
  id: string
): Promise<ResolvedExternalBrowserTarget | null> {
  return (await listExternalBrowserTargets()).find((target) => target.id === id) ?? null
}

export function externalBrowserTargetLabel(target: ExternalBrowserTarget): string {
  return target.profileName ? `${target.browserName} — ${target.profileName}` : target.browserName
}
