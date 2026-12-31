import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import {
  SYSTEM_BROWSER_TARGET_ID,
  type ExternalBrowserFolderRule,
  type ExternalBrowserTarget
} from '#shared/shell/external-browser/external-browser-types'
import { Button } from '../../../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsGroup } from '../../section-layout/SettingsGroup'

function targetLabel(target: ExternalBrowserTarget): string {
  return target.profileName ? `${target.browserName} — ${target.profileName}` : target.browserName
}

const SEARCH_KEYWORDS = ['external browser', 'brave', 'chrome', 'profile', 'folder', 'open link']

export function BrowserExternalBrowserFoldersSetting(): React.JSX.Element | null {
  const t = useTranslate()
  const shellApi = window.api.shell
  const [targets, setTargets] = useState<ExternalBrowserTarget[] | null>(null)
  const [rules, setRules] = useState<ExternalBrowserFolderRule[]>([])
  const [saveFailed, setSaveFailed] = useState(false)

  const reload = useCallback(async () => {
    const [list, saved] = await Promise.all([
      shellApi.listExternalBrowsers?.() ?? Promise.resolve([]),
      shellApi.listExternalBrowserFolderRules?.() ?? Promise.resolve([])
    ])
    setTargets(list)
    setRules(saved)
  }, [shellApi])

  useEffect(() => {
    void reload()
  }, [reload])

  if (!shellApi.listExternalBrowserFolderRules || (targets && targets.length === 0)) {
    return null
  }

  const title = t('components.BrowserExternalBrowserFoldersSetting.title', 'Browser per folder')
  const description = t(
    'components.BrowserExternalBrowserFoldersSetting.description',
    'Links opened outside Orca use the browser profile remembered for the folder they come from (a terminal’s current folder, or its workspace). A folder’s choice also covers its subfolders. Pick "Always use for…" in the browser menu to add one.'
  )
  const blockedBrowsers = (targets ?? [])
    .filter((target) => target.profilesBlocked)
    .map((target) => target.browserName)
    .join(', ')
  const isListed = (id: string): boolean =>
    id === SYSTEM_BROWSER_TARGET_ID || (targets ?? []).some((target) => target.id === id)
  const save = (folder: string, targetId: string | null): void => {
    setSaveFailed(false)
    void Promise.resolve(shellApi.setExternalBrowserFolderRule?.(folder, targetId))
      .then(reload)
      .catch(() => setSaveFailed(true))
  }

  return (
    <SettingsGroup>
      <SearchableSetting
        title={title}
        description={description}
        keywords={SEARCH_KEYWORDS}
        className="space-y-3 py-3"
      >
        <div className="min-w-0 space-y-1">
          <div className="text-sm font-semibold">{title}</div>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {blockedBrowsers ? (
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 text-xs text-muted-foreground">
              {t(
                'components.BrowserExternalBrowserFoldersSetting.profilesBlocked',
                'macOS is hiding the profiles of {{browsers}}. Give Orca Full Disk Access, then restart Orca.',
                { browsers: blockedBrowsers }
              )}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void window.api.developerPermissions.openSettings({ id: 'full-disk-access' })
              }
            >
              {t(
                'components.BrowserExternalBrowserFoldersSetting.openFullDiskAccess',
                'Open Full Disk Access'
              )}
            </Button>
          </div>
        ) : null}
        {rules.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'components.BrowserExternalBrowserFoldersSetting.empty',
              'No folders yet. Links ask which browser to use.'
            )}
          </p>
        ) : (
          <div className="space-y-2">
            {rules.map((rule) => (
              <div key={rule.folder} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-xs" title={rule.folder}>
                  {rule.folder}
                </span>
                <Select value={rule.targetId} onValueChange={(next) => save(rule.folder, next)}>
                  <SelectTrigger size="sm" className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SYSTEM_BROWSER_TARGET_ID}>
                      {t(
                        'components.BrowserExternalBrowserFoldersSetting.system',
                        'System default browser'
                      )}
                    </SelectItem>
                    {(targets ?? []).map((target) => (
                      <SelectItem key={target.id} value={target.id}>
                        {targetLabel(target)}
                      </SelectItem>
                    ))}
                    {isListed(rule.targetId) ? null : (
                      <SelectItem value={rule.targetId}>
                        {rule.targetId.split(':').at(-1)}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('components.BrowserExternalBrowserFoldersSetting.remove', 'Forget')}
                  onClick={() => save(rule.folder, null)}
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
        )}
        {saveFailed ? (
          <p className="text-xs text-destructive">
            {t(
              'components.BrowserExternalBrowserFoldersSetting.saveFailed',
              "Couldn't save the folder's browser."
            )}
          </p>
        ) : null}
      </SearchableSetting>
    </SettingsGroup>
  )
}
