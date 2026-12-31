import { useEffect, useState } from 'react'
import { Check, Circle, Minus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import {
  FORK_BUILD_STAGES,
  type ForkBuild,
  type UpdateStatus
} from '#shared/updater/update-status-types'

function BuildSteps({ build }: { build: ForkBuild }): React.JSX.Element {
  const t = useTranslate()
  const labels: Record<ForkBuild['stage'], string> = {
    source: t('updates.fork.source', 'Get the latest code'),
    compile: t('updates.fork.compile', 'Compile Orca'),
    native: t('updates.fork.native', 'Build native parts'),
    package: t('updates.fork.package', 'Package the app')
  }
  const current = FORK_BUILD_STAGES.indexOf(build.stage)
  return (
    <ol className="flex flex-col gap-2 text-sm">
      {FORK_BUILD_STAGES.map((stage, index) => (
        <li
          key={stage}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'flex items-center gap-2',
            index === current ? 'text-foreground' : 'text-muted-foreground'
          )}
        >
          {index < current ? (
            <Check className="size-3.5 shrink-0" aria-hidden />
          ) : index === current ? (
            <LoadingSpinner className="size-3.5 shrink-0" />
          ) : (
            <Circle className="size-3.5 shrink-0 opacity-40" aria-hidden />
          )}
          {labels[stage]}
        </li>
      ))}
    </ol>
  )
}

function Elapsed({ since }: { since: number }): React.JSX.Element {
  const [now, setNow] = useState(Date.now)
  useEffect(
    () => installWindowVisibilityInterval({ run: () => setNow(Date.now()), intervalMs: 1_000 }),
    []
  )
  const seconds = Math.max(0, Math.floor((now - since) / 1_000))
  return (
    // The card is a live region; a ticking clock must not be read out.
    <span aria-hidden className="text-xs tabular-nums text-muted-foreground">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}

/** The fork's update: the steps of its build, then the choice to restart into it. */
export function ForkUpdateCardContent({
  status,
  build,
  restartError,
  onRestart,
  onClose
}: {
  status: Extract<UpdateStatus, { state: 'downloading' | 'downloaded' | 'error' }>
  build: ForkBuild
  restartError: string | null
  onRestart: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const restarting = status.state === 'downloaded' && status.installing === true
  const error = status.state === 'error' ? status.message : restartError
  const title = error
    ? t('updates.fork.failed', 'Update failed')
    : restarting
      ? t('updates.fork.restarting', 'Restarting Orca')
      : status.state === 'downloaded'
        ? t('updates.fork.ready', 'Update ready')
        : t('updates.fork.building', 'Building update')
  return (
    <div className="flex flex-col gap-3 p-4" aria-busy={restarting || undefined}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          {title}
          {status.state === 'downloading' ? <Elapsed since={build.startedAt} /> : null}
        </h3>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0 min-w-[44px] min-h-[44px] -m-2"
          onClick={onClose}
          aria-label={t('auto.components.UpdateCard.8acbdd3961', 'Minimize to status bar')}
        >
          <Minus className="size-3.5" />
        </Button>
      </div>
      {error ? (
        <>
          <p className="text-sm break-words text-destructive">{error}</p>
          <p className="text-xs break-all text-muted-foreground select-text">
            {t('updates.fork.log', 'Log: {{path}}', { path: build.logPath })}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => void window.api.updater.check()}
          >
            {t('auto.components.UpdateCard.2c2d3e03ca', 'Try Again')}
          </Button>
        </>
      ) : status.state === 'downloading' ? (
        <>
          <BuildSteps build={build} />
          <p className="text-xs text-muted-foreground">
            {t('updates.fork.keepWorking', 'Keep working. Orca restarts only when you choose to.')}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {restarting
              ? t('updates.fork.restartingDetail', 'Orca closes, installs the update and reopens.')
              : t(
                  'updates.fork.readyDetail',
                  'Build {{version}} is ready. Restart Orca to use it?',
                  {
                    version: status.version
                  }
                )}
          </p>
          {restarting ? null : (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" onClick={onClose}>
                {t('updates.installOnQuit.later', 'Later')}
              </Button>
              <Button variant="default" size="sm" className="flex-1" onClick={onRestart}>
                {t('auto.components.UpdateCard.68b235d264', 'Restart to Update')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
