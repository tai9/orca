import { useEffect, useState } from 'react'
import { UserRound } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { ClaudeAccountIcon } from '../../../provider-accounts/ClaudeAccountIcon'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { getManagedAccountInlineLabel } from '#shared/agent-accounts/managed-account-display-names'
import {
  CLAUDE_ACCOUNT_PIN_SYSTEM,
  CLAUDE_FOLDER_PIN_PREFIX
} from '#shared/agent-accounts/claude/claude-profile-routing'

// About a minute: continuing a long conversation imports its history before the record exists.
const PIN_READ_ATTEMPTS = 20
const PIN_READ_RETRY_MS = 300

/** Which Claude account this local chat runs on: its own pin, else the status bar selection. */
export function NativeChatClaudeAccountItem({
  sessionId,
  className
}: {
  sessionId: string
  className: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const accounts = useAppStoreKey('settings', (settings) => settings?.claudeManagedAccounts)
  const selectedId = useAppStoreKey(
    'settings',
    (settings) =>
      settings?.activeClaudeManagedAccountIdsByRuntime?.host ??
      settings?.activeClaudeManagedAccountId ??
      null
  )
  // Why: a fresh chat's composer mounts before its session record exists, so the first reads
  // can fail; each failure schedules another attempt before falling back to the selection.
  // Keyed by session so another chat's read never shows here.
  const [read, setRead] = useState<{
    sessionId: string
    attempt: number
    pin?: string | null
    folderAccountId?: string
  }>({
    sessionId,
    attempt: 0
  })
  const current: typeof read = read.sessionId === sessionId ? read : { sessionId, attempt: 0 }
  const attempt = current.attempt
  const pin = current.pin
  const settled = pin !== undefined
  useEffect(() => {
    if (settled) {
      return
    }
    let live = true
    const timer = setTimeout(() => {
      callStructuredAgentSession({ kind: 'local' }, 'agentSession.claudeAccountPin', { sessionId })
        .then((result) => live && setRead({ sessionId, attempt, ...result }))
        .catch(() => {
          if (!live) {
            return
          }
          setRead(
            attempt + 1 >= PIN_READ_ATTEMPTS
              ? { sessionId, attempt, pin: null }
              : { sessionId, attempt: attempt + 1 }
          )
        })
    }, PIN_READ_RETRY_MS * attempt)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [sessionId, attempt, settled])
  if (pin === undefined) {
    return null
  }
  const accountId = pin === null ? selectedId : pin === CLAUDE_ACCOUNT_PIN_SYSTEM ? null : pin
  const account = accountId ? accounts?.find((entry) => entry.id === accountId) : undefined
  const label = account
    ? getManagedAccountInlineLabel(account)
    : pin?.startsWith(CLAUDE_FOLDER_PIN_PREFIX)
      ? pin.split(/[\\/]/).findLast(Boolean)
      : t('accounts.cliLogin.name', '{{agent}} CLI login', { agent: 'Claude' })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex min-w-0 max-w-56 shrink items-center gap-1">
          <ClaudeAccountIcon
            accountId={current.folderAccountId ?? accountId}
            fallback={<UserRound className="size-3 shrink-0" aria-hidden />}
          />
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
