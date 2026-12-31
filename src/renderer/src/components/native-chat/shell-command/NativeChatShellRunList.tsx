import { Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import {
  dismissNativeChatShellRun,
  resumeNativeChatShellRun,
  sendNativeChatShellRun,
  stopNativeChatShellRun,
  useNativeChatShellRuns,
  type NativeChatShellRun
} from './native-chat-shell-runs'
import { NativeChatShellTurnBody } from './NativeChatShellTurnBody'

/** `!` commands still running, or whose output could not reach the agent. */
export function NativeChatShellRunList({
  sessionId
}: {
  sessionId: string
}): React.JSX.Element | null {
  const runs = useNativeChatShellRuns(sessionId).filter((run) => run.phase !== 'sending')
  return runs.length === 0 ? null : (
    <div data-composer-tray-item="">
      {runs.map((run) => (
        <NativeChatShellRunRow key={run.id} run={run} />
      ))}
    </div>
  )
}

function NativeChatShellRunRow({ run }: { run: NativeChatShellRun }): React.JSX.Element {
  const t = useTranslate()
  const active = run.phase === 'running' || run.phase === 'stopping'
  const notice =
    run.phase === 'unsent'
      ? t('components.native-chat.shellCommand.unsent', 'The agent didn’t get this output.')
      : run.failure === 'unsupported'
        ? t(
            'components.native-chat.shellCommand.unsupported',
            'Commands can’t run from this chat, because its agent runs on another host.'
          )
        : run.failure === 'lost'
          ? t(
              'components.native-chat.shellCommand.lost',
              'Orca lost track of this command. It may still be running.'
            )
          : null
  return (
    <div data-composer-tray-row="" className="flex items-start gap-2 py-2 pr-1.5 pl-3">
      <div className="min-w-0 flex-1">
        <NativeChatShellTurnBody turn={run} running={active || run.phase === 'failed'} />
        {notice ? (
          <p role="alert" className="mt-1 ps-4 text-xs text-destructive">
            {notice}
          </p>
        ) : null}
      </div>
      {active ? (
        <div className="flex shrink-0 items-center gap-1">
          <LoadingSpinner className="size-3.5" />
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={run.phase === 'stopping'}
            onClick={() => stopNativeChatShellRun(run)}
          >
            <Square className="size-3" aria-hidden />
            {t('components.native-chat.shellCommand.stop', 'Stop')}
          </Button>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1">
          {run.phase === 'unsent' ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void sendNativeChatShellRun(run)}
            >
              {t('components.native-chat.queuedMessages.send', 'Send')}
            </Button>
          ) : null}
          {run.failure === 'lost' ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void resumeNativeChatShellRun(run)}
            >
              {t('components.native-chat.usage.retry', 'Try again')}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t('components.native-chat.dismissDeliveryNotice', 'Dismiss')}
            onClick={() => dismissNativeChatShellRun(run)}
          >
            <X />
          </Button>
        </div>
      )}
    </div>
  )
}
