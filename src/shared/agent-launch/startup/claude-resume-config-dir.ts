import type { AgentProviderSessionMetadata } from '../../agent-session/lifecycle/agent-session-resume'
import { quoteStartupArg, type AgentStartupShell } from './tui-agent-startup-shell'

const TRANSCRIPT_IN_CONFIG_DIR = /^(\/.+)\/projects\/[^/]+\/[^/]+\.jsonl$/

/**
 * The user's own Claude config folder a conversation was written in, when it is not the default.
 * A session started through a wrapper such as `CLAUDE_CONFIG_DIR=~/.claude-work claude` keeps its
 * transcript there, and a resume without that folder looks in ~/.claude and finds nothing.
 */
export function claudeResumeConfigDir(
  providerSession: Pick<AgentProviderSessionMetadata, 'transcriptPath'>
): string | null {
  const dir = providerSession.transcriptPath?.match(TRANSCRIPT_IN_CONFIG_DIR)?.[1]
  if (!dir) {
    return null
  }
  // Why not ~/.claude: naming it moves Claude's settings file from ~/.claude.json into the folder.
  if (dir.endsWith('/.claude')) {
    return null
  }
  // Why not Orca's own account folders: the pane's account pointer already picks those.
  if (dir.includes('/claude-profiles/')) {
    return null
  }
  return dir
}

/** Runs a Claude resume in the config folder its conversation was written in (POSIX shells). */
export function withClaudeResumeConfigDir(
  command: string,
  providerSession: Pick<AgentProviderSessionMetadata, 'transcriptPath'>,
  shell: AgentStartupShell
): string {
  const dir = claudeResumeConfigDir(providerSession)
  if (!dir || shell !== 'posix' || /(^|\s)CLAUDE_CONFIG_DIR=/.test(command)) {
    return command
  }
  return `CLAUDE_CONFIG_DIR=${quoteStartupArg(dir, shell)} ${command}`
}
