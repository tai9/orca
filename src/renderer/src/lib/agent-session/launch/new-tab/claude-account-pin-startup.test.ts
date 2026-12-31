import { expect, it } from 'vitest'
import { CLAUDE_ACCOUNT_PIN_ENV } from '../../../../../../shared/agent-accounts/claude/claude-profile-routing'
import { buildAgentResumeStartupPlan } from '../../../../../../shared/agent-launch/startup/tui-agent-resume-startup'
import { resolveResumeLaunchRecipe } from '../../../../../../shared/agent-launch/choices/resume-launch-recipe'
import { withClaudeAccountPin } from './claude-account-pin-startup'

const plan = { env: { A: '1' }, launchConfig: { agentArgs: '', agentEnv: { B: '2' } } }

it('leaves an unpinned launch as it is', () => {
  expect(withClaudeAccountPin(plan, undefined)).toEqual({
    env: plan.env,
    launchConfig: plan.launchConfig
  })
})

it('keeps the pinned account through a restore', () => {
  const pinned = withClaudeAccountPin(plan, 'acct-1')
  expect(pinned.env).toEqual({ A: '1', [CLAUDE_ACCOUNT_PIN_ENV]: 'acct-1' })
  const restored = buildAgentResumeStartupPlan({
    agent: 'claude',
    providerSession: { key: 'session_id', id: 'abc' },
    cmdOverrides: {},
    platform: 'darwin',
    shell: 'posix',
    ...resolveResumeLaunchRecipe(pinned.launchConfig, 'claude', null, {})
  })
  expect(restored?.env?.[CLAUDE_ACCOUNT_PIN_ENV]).toBe('acct-1')
  expect(restored?.launchConfig.agentEnv[CLAUDE_ACCOUNT_PIN_ENV]).toBe('acct-1')
})
