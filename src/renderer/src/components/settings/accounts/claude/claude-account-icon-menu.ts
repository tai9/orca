import { toast } from 'sonner'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { repoIconPickFailureText } from '../../repository/identity/repo-icon-pick-failure-text'

export type ClaudeAccountIconMenu = { onChoose: () => void; onRemove?: () => void }

/** The menu actions that choose or remove a saved Claude account's icon on this computer. */
export function claudeAccountIconMenu(
  accountId: string,
  readIcons: () => GlobalSettings['claudeAccountIcons'],
  updateSettings: (updates: Partial<GlobalSettings>) => Promise<void> | void
): ClaudeAccountIconMenu {
  const choose = async (): Promise<void> => {
    try {
      const picked = await window.api.shell.pickRepoIconImage()
      if (!picked) {
        return
      }
      if ('error' in picked) {
        toast.error(repoIconPickFailureText(picked))
        return
      }
      await updateSettings({
        claudeAccountIcons: { ...readIcons(), [accountId]: picked.dataUrl }
      })
    } catch (error) {
      toast.error(readIpcErrorDetail(error) ?? String(error))
    }
  }
  const remove = (): void => {
    const { [accountId]: _removed, ...rest } = readIcons() ?? {}
    void updateSettings({ claudeAccountIcons: rest })
  }
  return {
    onChoose: () => void choose(),
    ...(readIcons()?.[accountId] ? { onRemove: remove } : {})
  }
}
