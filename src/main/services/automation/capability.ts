import { application } from '@application'

/** The single field shared call sites need from the automation service. */
interface AutomationCapability {
  readonly available?: boolean
}

/**
 * Whether this build ships a working automation REPL.
 *
 * The desktop registers `AutomationReplService`; the web server registers a stub
 * whose entry points all report the capability as absent. Shared call sites ask
 * here before advertising `automation_repl`/`automation_repl_reset` or mounting
 * the Agent's `automation` MCP server, so a build without the runtime never
 * offers tools whose first call would throw.
 */
export function automationReplAvailable(): boolean {
  const service = application.get('AutomationReplService') as AutomationCapability | undefined
  return service?.available === true
}
