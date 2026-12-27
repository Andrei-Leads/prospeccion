import type { Fetch } from './checks.ts'

/** Slack solo pide escapar estos tres. */
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** `null` si Slack aceptó el mensaje; si no, el motivo (nunca la dirección, que es secreta). */
export async function send(webhook: string | undefined, text: string, fetch_: Fetch): Promise<string | null> {
  const url = webhook?.trim()
  if (!url) return 'SLACK_WEBHOOK_URL is missing'
  if (!url.startsWith('https://hooks.slack.com/')) return 'SLACK_WEBHOOK_URL is not a Slack address'
  try {
    const r = await fetch_(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(10_000),
    })
    await r.body?.cancel()
    return r.ok ? null : `Slack refused the message (${r.status})`
  } catch {
    return 'Slack does not answer'
  }
}
