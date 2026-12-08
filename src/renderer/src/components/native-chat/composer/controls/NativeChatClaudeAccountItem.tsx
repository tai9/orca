import { useEffect, useState } from 'react'
import { UserRound } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { getManagedAccountInlineLabel } from '../../../../../../shared/agent-accounts/managed-account-display-names'
import { CLAUDE_ACCOUNT_PIN_SYSTEM } from '../../../../../../shared/agent-accounts/claude/claude-profile-routing'

/** Which Claude account this local chat runs on: its own pin, else the status bar selection. */
export function NativeChatClaudeAccountItem({
  sessionId,
  className
}: {
  sessionId: string
  className: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const [pin, setPin] = useState<string | null | undefined>(undefined)
  const accounts = useAppStore((s) => s.settings?.claudeManagedAccounts)
  const selectedId = useAppStore(
    (s) =>
      s.settings?.activeClaudeManagedAccountIdsByRuntime?.host ??
      s.settings?.activeClaudeManagedAccountId ??
      null
  )
  useEffect(() => {
    let live = true
    setPin(undefined)
    callStructuredAgentSession<{ pin: string | null }>(
      { kind: 'local' },
      'agentSession.claudeAccountPin',
      { sessionId }
    )
      .then((result) => live && setPin(result.pin))
      .catch(() => live && setPin(null))
    return () => {
      live = false
    }
  }, [sessionId])
  if (pin === undefined) {
    return null
  }
  const accountId = pin === null ? selectedId : pin === CLAUDE_ACCOUNT_PIN_SYSTEM ? null : pin
  const account = accountId ? accounts?.find((entry) => entry.id === accountId) : undefined
  const label = account
    ? getManagedAccountInlineLabel(account)
    : t('accounts.claude.systemDefault', 'System default')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex min-w-0 max-w-56 shrink items-center gap-1">
          <UserRound className="size-3 shrink-0" aria-hidden />
          <span className={className}>{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {pin === null
          ? t(
              'components.native-chat.claudeAccount.follows',
              'Follows the Claude account selected in the status bar'
            )
          : t('components.native-chat.claudeAccount.pinned', 'This chat always uses this account')}
      </TooltipContent>
    </Tooltip>
  )
}
