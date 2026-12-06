/**
 * Claude on Vertex AI: billed on the GCP account, authenticated by the function's service
 * account (no API key), data processed in the EU multi-region by default.
 *
 * Refusals: Vertex has no server-side `fallbacks` parameter, so the SDK's client-side middleware
 * retries a refused request on the fallback model (beta surface; applies to client.beta.messages).
 */
import { AnthropicVertex } from '@anthropic-ai/vertex-sdk'
import { betaRefusalFallbackMiddleware } from '@anthropic-ai/sdk'
import { defineString } from 'firebase-functions/params'

export const CLAUDE_MODEL = defineString('CLAUDE_MODEL', { default: 'claude-opus-5-5' })
export const CLAUDE_FALLBACK_MODEL = defineString('CLAUDE_FALLBACK_MODEL', { default: 'claude-opus-4-8' })
/** "eu" keeps processing in the EU (GDPR); "global" has the best availability. */
export const CLAUDE_REGION = defineString('CLAUDE_REGION', { default: 'eu' })

let client: AnthropicVertex | null = null

export function claude(): AnthropicVertex {
  if (!client) {
    client = new AnthropicVertex({
      projectId: process.env.GCLOUD_PROJECT,
      region: CLAUDE_REGION.value(),
      middleware: [betaRefusalFallbackMiddleware([{ model: CLAUDE_FALLBACK_MODEL.value() }])],
      maxRetries: 2,
    })
  }
  return client
}
