const SOURCE_FOLDER_TTL_MS = 30_000

let pendingSourceFolder: { folder: string; at: number } | null = null

/** A terminal click records its pane's live cwd; the system-browser open that follows consumes it. */
export function noteExternalBrowserSourceFolder(folder: string | null | undefined): void {
  pendingSourceFolder = folder?.trim() ? { folder, at: Date.now() } : null
}

function takeSourceFolder(): string | null {
  const pending = pendingSourceFolder
  pendingSourceFolder = null
  return pending && Date.now() - pending.at < SOURCE_FOLDER_TTL_MS ? pending.folder : null
}

/** Worktree ids are `${repoId}::${path}`; the path is the workspace folder. */
function workspaceFolder(worktreeId: string | null | undefined): string | null {
  const separator = worktreeId?.indexOf('::') ?? -1
  return worktreeId && separator >= 0 ? worktreeId.slice(separator + 2) || null : null
}

export function externalBrowserSourceFolder(
  worktreeId: string | null | undefined,
  activeWorktreeId: string | null | undefined
): string | null {
  return takeSourceFolder() ?? workspaceFolder(worktreeId ?? activeWorktreeId)
}

/** Resolves false when the person dismissed the picker; rejects when the launch failed. */
export async function openUrlInExternalBrowser(
  url: string,
  folder: string | null
): Promise<boolean> {
  const openRouted = window.api.shell.openUrlRouted
  if (!openRouted) {
    await window.api.shell.openUrl(url)
    return true
  }
  const result = await openRouted({ url, folder })
  if (result === 'failed') {
    throw new Error('external browser launch failed')
  }
  return result === 'opened'
}
