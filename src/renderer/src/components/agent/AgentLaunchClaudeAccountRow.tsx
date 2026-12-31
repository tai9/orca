import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { ClaudeAccountIcon } from '../provider-accounts/ClaudeAccountIcon'
import { getManagedAccountInlineLabel } from '#shared/agent-accounts/managed-account-display-names'
import { CLAUDE_ACCOUNT_PIN_SYSTEM } from '#shared/agent-accounts/claude/claude-profile-routing'

const FOLLOW_SELECTION = 'selection'

/** Picks the Claude account one local launch runs on; unset follows the status bar selection. */
export function AgentLaunchClaudeAccountRow({
  pin,
  disabled,
  onChange
}: {
  pin: string | undefined
  disabled?: boolean
  onChange: (pin: string | undefined) => void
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
  const localAccounts = (accounts ?? []).filter((account) => account.managedAuthRuntime !== 'wsl')
  if (localAccounts.length === 0) {
    return null
  }
  const systemLabel = t('accounts.cliLogin.name', '{{agent}} CLI login', { agent: 'Claude' })
  const labelOf = (id: string | null): string => {
    const account = id ? localAccounts.find((entry) => entry.id === id) : undefined
    return account ? getManagedAccountInlineLabel(account) : systemLabel
  }
  const current =
    pin === undefined
      ? t('agentPicker.claudeAccountSelected', 'Selected · {{account}}', {
          account: labelOf(selectedId)
        })
      : labelOf(pin === CLAUDE_ACCOUNT_PIN_SYSTEM ? null : pin)
  return (
    <div className="flex min-h-7 min-w-0 items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">
        {t('agentPicker.claudeAccount', 'Account')}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={disabled}>
          <Button
            type="button"
            variant="outline"
            size="xs"
            aria-label={t('agentPicker.claudeAccountLabel', 'Claude account for this launch')}
            className="min-w-0 max-w-full"
          >
            <ClaudeAccountIcon accountId={pin ?? selectedId} />
            <span className="truncate text-xs">{current}</span>
            <ChevronDown className="size-3 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          collisionPadding={8}
          className="w-72 max-w-(--radix-dropdown-menu-content-available-width)"
        >
          <DropdownMenuRadioGroup
            value={pin ?? FOLLOW_SELECTION}
            onValueChange={(value) => onChange(value === FOLLOW_SELECTION ? undefined : value)}
          >
            <DropdownMenuRadioItem value={FOLLOW_SELECTION}>
              <ClaudeAccountIcon accountId={selectedId} />
              {t('agentPicker.claudeAccountSelected', 'Selected · {{account}}', {
                account: labelOf(selectedId)
              })}
            </DropdownMenuRadioItem>
            <DropdownMenuSeparator />
            <DropdownMenuRadioItem value={CLAUDE_ACCOUNT_PIN_SYSTEM}>
              {systemLabel}
            </DropdownMenuRadioItem>
            {localAccounts.map((account) => (
              <DropdownMenuRadioItem key={account.id} value={account.id}>
                <ClaudeAccountIcon accountId={account.id} />
                <span className="truncate">{getManagedAccountInlineLabel(account)}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
