import { CLAUDE_ACCOUNT_PIN_ENV } from '../../../../../../shared/agent-accounts/claude/claude-profile-routing'
import type { SleepingAgentLaunchConfig } from '../../../../../../shared/agent-session/lifecycle/resume/sleeping-agent-launch-config'

/** A pinned Claude launch: the pin goes in the spawn env and in the launch config a restore spawns from. */
export function withClaudeAccountPin(
  plan: { env?: Record<string, string>; launchConfig: SleepingAgentLaunchConfig },
  pin: string | undefined
): { env: Record<string, string> | undefined; launchConfig: SleepingAgentLaunchConfig } {
  if (!pin) {
    return { env: plan.env, launchConfig: plan.launchConfig }
  }
  return {
    env: { ...plan.env, [CLAUDE_ACCOUNT_PIN_ENV]: pin },
    // Why: a restored pane is spawned from the launch config, so without it the pin is lost on restart.
    launchConfig: {
      ...plan.launchConfig,
      agentEnv: { ...plan.launchConfig.agentEnv, [CLAUDE_ACCOUNT_PIN_ENV]: pin }
    }
  }
}
