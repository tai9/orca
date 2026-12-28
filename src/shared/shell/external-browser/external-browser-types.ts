/** `system` = OS default; `chromium:<browserKey>:<profileDir>`; `app:<appName>`. */
export type ExternalBrowserTargetId = string

export const SYSTEM_BROWSER_TARGET_ID: ExternalBrowserTargetId = 'system'

export type ExternalBrowserTarget = {
  id: ExternalBrowserTargetId
  browserName: string
  /** Absent for browsers opened without a profile. */
  profileName?: string
  /** macOS denied reading this browser's profiles, so only the browser itself is offered. */
  profilesBlocked?: true
}

/** A folder's remembered browser; it also covers the folder's subfolders without their own rule. */
export type ExternalBrowserFolderRule = {
  folder: string
  targetId: ExternalBrowserTargetId
}

export type OpenUrlRoutedRequest = {
  url: string
  /** The folder the link came from: a terminal's live cwd, else its workspace folder. */
  folder?: string | null
}

/** `cancelled` = the picker closed without a choice. */
export type OpenUrlRoutedResult = 'opened' | 'cancelled' | 'failed'
