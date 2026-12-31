import type { GlobalSettings } from '#shared/settings/global-settings-types'
import type { HttpLinkActionDestinations } from '@/lib/browser/navigation/http-link-destinations'
import type { LinkActionRequest } from '@/components/link-actions/link-action-request'
import {
  isTerminalLinkActionActivation,
  isTerminalLinkDirectActivation
} from './terminal-link-activation'

export type TerminalLinkClickBehavior = 'actions' | 'open' | 'orca' | 'none'

/** Resolves the new preference while keeping older profiles behaviorally identical. */
export function terminalLinkClickBehaviorFor(
  settings:
    | Pick<GlobalSettings, 'terminalLinkClickBehavior' | 'terminalLinkActionPopoverEnabled'>
    | null
    | undefined
): TerminalLinkClickBehavior {
  const behavior = settings?.terminalLinkClickBehavior
  if (behavior === 'open' || behavior === 'orca' || behavior === 'none') {
    return behavior
  }
  return settings?.terminalLinkActionPopoverEnabled === false ? 'none' : 'actions'
}

type LinkClick = Parameters<typeof isTerminalLinkDirectActivation>[0]

/** With plain click opening in Orca, Shift+Mod+click is what shows the actions. */
export function isLinkActionsChord(
  event: LinkClick,
  behavior: TerminalLinkClickBehavior | undefined
): boolean {
  return behavior === 'orca' && event?.shiftKey === true && isTerminalLinkDirectActivation(event)
}

/** A plain click set to open in Orca puts Orca first wherever the link can open there. */
export function plainClickLinkDestinations<T extends HttpLinkActionDestinations | undefined>(
  event: LinkClick,
  behavior: TerminalLinkClickBehavior | undefined,
  destinations: T
): T | HttpLinkActionDestinations {
  return behavior === 'orca' &&
    isTerminalLinkActionActivation(event) &&
    destinations?.alternate === 'orca'
    ? { primary: 'orca', alternate: destinations.primary }
    : destinations
}

/** Shift+Mod+click showed these rows, so none may claim it as its own shortcut. */
export function withoutAlternateShortcut<
  T extends Pick<LinkActionRequest, 'alternate' | 'secondaryActions'>
>({ alternate, ...request }: T): Omit<T, 'alternate'> {
  return alternate
    ? { ...request, secondaryActions: [alternate, ...(request.secondaryActions ?? [])] }
    : request
}
