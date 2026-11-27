import { resolveCherryCloudApiOrigin } from '@main/services/cherryCloud/CherryCloudService'
import { DIAGNOSTIC_UPLOAD_URL } from '@main/services/diagnostics'
import { resolveRegistryBaseUrl } from '@main/services/ProviderRegistryUpdaterService'

import type { NetworkEndpoint } from './types'

/**
 * Local adaptation (Web fork): the updater owns this URL through `AppUpdaterService`, but that
 * module pulls in `electron-updater`, which the web build does not ship. The doctor's update
 * endpoint probe still needs the feed, so the constant is repeated here — keep it in step with
 * `AppUpdaterService.ts`.
 */
const RELEASE_HISTORY_URL = 'https://releases.cherry-ai.com/release-history.json'

/** Built-in URLs use their owning services' resolution, including the updater's country detection. */
export async function builtinEndpoints(): Promise<readonly NetworkEndpoint[]> {
  return [
    { id: 'update', url: RELEASE_HISTORY_URL },
    { id: 'registry', url: `${await resolveRegistryBaseUrl()}/manifest.json` },
    { id: 'cloud', url: resolveCherryCloudApiOrigin() },
    { id: 'diagnostics', url: DIAGNOSTIC_UPLOAD_URL }
  ]
}
