import { runProcess } from '@orca/process-host'
import {
  BrowserWindow,
  Menu,
  shell,
  type IpcMainInvokeEvent,
  type MenuItemConstructorOptions
} from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import {
  SYSTEM_BROWSER_TARGET_ID,
  type ExternalBrowserFolderRule,
  type ExternalBrowserTarget,
  type OpenUrlRoutedRequest,
  type OpenUrlRoutedResult
} from '../../../../shared/shell/external-browser/external-browser-types'
import {
  externalBrowserTargetLabel,
  findExternalBrowserTarget,
  listExternalBrowserTargets,
  resolveSavedTarget,
  type ResolvedExternalBrowserTarget
} from './external-browser-catalog'
import { openPrivacyPane } from '../../developer-permissions/developer-permissions'
import { homedir } from 'node:os'
import { basename } from 'node:path'
import {
  findFolderExternalBrowserRule,
  listFolderExternalBrowserRules,
  normalizeFolder,
  setFolderExternalBrowserRule
} from './external-browser-choices'

function displayFolder(folder: string): string {
  const home = homedir()
  return folder === home || folder.startsWith(`${home}/`) ? `~${folder.slice(home.length)}` : folder
}

function folderName(folder: string): string {
  return basename(folder) || folder
}

function parseHttpUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') {
    return null
  }
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null
  } catch {
    return null
  }
}

async function launch(url: string, target: ResolvedExternalBrowserTarget | null): Promise<void> {
  if (!target) {
    await shell.openExternal(url)
    return
  }
  // `-n` lets a running Chromium receive --profile-directory; it hands the URL to the live instance.
  const args = target.profileDir
    ? ['-na', target.appName, '--args', `--profile-directory=${target.profileDir}`, url]
    : ['-a', target.appName, url]
  const result = await runProcess({ program: '/usr/bin/open', args, timeoutMs: 15_000 })
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || `open exited with ${String(result.code)}`)
  }
}

type PickResult = { targetId: string; remember: boolean } | null

function pickTarget(
  event: IpcMainInvokeEvent,
  targets: readonly ResolvedExternalBrowserTarget[],
  folder: string | null,
  url: string
): Promise<PickResult> {
  return new Promise((resolve) => {
    let settled = false
    const settle = (result: PickResult): void => {
      if (!settled) {
        settled = true
        resolve(result)
      }
    }
    const systemTarget: ExternalBrowserTarget = {
      id: SYSTEM_BROWSER_TARGET_ID,
      browserName: 'System default browser'
    }
    const items = (remember: boolean): MenuItemConstructorOptions[] =>
      [...targets, systemTarget].map((target) => ({
        label: externalBrowserTargetLabel(target),
        click: () => settle({ targetId: target.id, remember })
      }))

    let host = url
    try {
      host = new URL(url).host
    } catch {
      // keep raw url
    }
    const template: MenuItemConstructorOptions[] = [
      { label: `Open ${host} with…`, enabled: false },
      { type: 'separator' },
      ...items(false)
    ]
    // A home-wide rule would silently cover every project, so home is never offered.
    if (folder && folder !== homedir()) {
      template.push(
        { type: 'separator' },
        { label: `Folder: ${displayFolder(folder)}`, enabled: false },
        { label: `Always use for “${folderName(folder)}”`, submenu: items(true) }
      )
    }
    const blocked = targets.filter((target) => target.profilesBlocked)
    if (blocked.length > 0) {
      template.push(
        { type: 'separator' },
        {
          label: `macOS is hiding ${blocked.map((target) => target.browserName).join(', ')} profiles`,
          enabled: false
        },
        {
          label: 'Allow Full Disk Access, then Restart Orca…',
          click: () => {
            settle(null)
            void openPrivacyPane('full-disk-access').catch((error: unknown) =>
              console.error('[external-browser] could not open privacy settings:', error)
            )
          }
        }
      )
    }
    const window = BrowserWindow.fromWebContents(event.sender) ?? undefined
    Menu.buildFromTemplate(template).popup({
      window,
      // Why: on macOS the close callback can fire before the item's click; let the click win.
      callback: () => setTimeout(() => settle(null), 100)
    })
  })
}

async function openUrlRouted(
  event: IpcMainInvokeEvent,
  request: OpenUrlRoutedRequest
): Promise<OpenUrlRoutedResult> {
  const url = parseHttpUrl(request?.url)
  if (!url) {
    return 'failed'
  }
  const folder =
    typeof request.folder === 'string' && request.folder.trim()
      ? normalizeFolder(request.folder)
      : null
  try {
    const targets = await listExternalBrowserTargets()
    if (targets.length === 0) {
      await launch(url, null)
      return 'opened'
    }

    const savedId = folder ? (await findFolderExternalBrowserRule(folder))?.targetId : null
    if (savedId === SYSTEM_BROWSER_TARGET_ID) {
      await launch(url, null)
      return 'opened'
    }
    const saved = savedId ? resolveSavedTarget(savedId, targets) : null
    if (saved) {
      await launch(url, saved)
      return 'opened'
    }

    const picked = await pickTarget(event, targets, folder, url)
    if (!picked) {
      return 'cancelled'
    }
    if (picked.remember && folder) {
      await setFolderExternalBrowserRule(folder, picked.targetId)
    }
    const target =
      picked.targetId === SYSTEM_BROWSER_TARGET_ID
        ? null
        : await findExternalBrowserTarget(picked.targetId)
    await launch(url, target)
    return 'opened'
  } catch (error) {
    console.error('[external-browser] open failed:', error)
    return 'failed'
  }
}

export function registerExternalBrowserHandlers(ipc: IpcHandleRegistrar): void {
  ipc.handle('shell:openUrlRouted', (event, request: OpenUrlRoutedRequest) =>
    openUrlRouted(event, request)
  )
  ipc.handle('shell:listExternalBrowsers', async (): Promise<ExternalBrowserTarget[]> =>
    (await listExternalBrowserTargets()).map(
      ({ id, browserName, profileName, profilesBlocked }) => ({
        id,
        browserName,
        profileName,
        profilesBlocked
      })
    )
  )
  ipc.handle('shell:listExternalBrowserFolderRules', (): Promise<ExternalBrowserFolderRule[]> =>
    listFolderExternalBrowserRules()
  )
  ipc.handle('shell:setExternalBrowserFolderRule', (_event, folder: unknown, targetId: unknown) => {
    if (typeof folder !== 'string' || !folder.trim()) {
      return
    }
    return setFolderExternalBrowserRule(
      folder,
      typeof targetId === 'string' && targetId ? targetId : null
    )
  })
}
