import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AgentSessionAccountHome } from '#shared/agent-session/lifecycle/accounts/agent-session-account-home'
import {
  readChatShellCommand,
  startChatShellCommand,
  stopChatShellCommand
} from '../../../../../native-chat/shell-command/chat-shell-command-runs'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { ShellCommandParams } from '#shared/rpc-contract/structured-agent-session/structured-agent-session-core-params'
import { chatPassiveReadFolder } from '../../../../agent-session/records/agent-session-passive-read-folder'
import { defineMethod } from '../../../core'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'

/** Claude signs in differently when its own default folder is named, so only another one is. */
function accountEnv(home: AgentSessionAccountHome): NodeJS.ProcessEnv {
  return 'variable' in home &&
    !(home.variable === 'CLAUDE_CONFIG_DIR' && home.path === join(homedir(), '.claude'))
    ? { [home.variable]: home.path }
    : {}
}

/** `! command` typed in a chat: runs in the chat's folder, with the account its agent uses. */
export const AGENT_SESSION_SHELL_COMMAND_METHOD = defineMethod({
  name: 'agentSession.shellCommand',
  permission: 'workspace',
  share: 'not-shared',
  callers: {
    phone: 'refused',
    teammate: { class: 'scoped', hostWindow: 'none', member: false }
  },
  params: ShellCommandParams,
  handler: async (
    { sessionId, runId, action },
    ctx
  ): Promise<RpcResultByMethod['agentSession.shellCommand']> => {
    const host = await requireInstalledStructuredHost(ctx, sessionId)
    const record = host.deps.store.getRecord(sessionId)
    if (!record) {
      // The chat is still being created; the caller asks again.
      throw new Error('session_not_found')
    }
    if (action.kind === 'start') {
      const { executionHostId, wslDistro } = record.location
      const { resolveWorkspacePath } = host.deps
      if (executionHostId !== LOCAL_EXECUTION_HOST_ID || wslDistro || !resolveWorkspacePath) {
        throw new Error('shell_command_host_unsupported')
      }
      startChatShellCommand({
        sessionId,
        runId,
        command: action.command,
        cwd: await chatPassiveReadFolder(record, resolveWorkspacePath),
        env: { ...process.env, ...accountEnv(record.accountHome) }
      })
    } else if (action.kind === 'stop') {
      stopChatShellCommand(sessionId, runId)
    }
    return readChatShellCommand(sessionId, runId)
  }
})
