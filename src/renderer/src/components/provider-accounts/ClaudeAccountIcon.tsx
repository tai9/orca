import { useAppStoreKey } from '@/store/use-app-store-keys'
import { cn } from '@/lib/class-names'

/** The PNG chosen for a saved Claude account in Settings, or `fallback` without one. */
export function ClaudeAccountIcon({
  accountId,
  className,
  fallback = null
}: {
  accountId: string | null | undefined
  className?: string
  fallback?: React.ReactNode
}): React.ReactNode {
  const src = useAppStoreKey('settings', (settings) =>
    accountId ? settings?.claudeAccountIcons?.[accountId] : undefined
  )
  return src ? (
    <img
      src={src}
      alt=""
      draggable={false}
      // Why the plate: a dark transparent logo would vanish on the dark theme.
      className={cn('size-4 shrink-0 rounded-sm object-contain dark:bg-white dark:p-px', className)}
    />
  ) : (
    fallback
  )
}
