# Health: what is watched and what to do

One list (`features.json`), read by everything else:

| Piece | Where | What it does |
|---|---|---|
| Gate | `gate.ts`, `.github/workflows/health.yml` | On every push. Fails if the code has something that is not on the list, or the list names something that no longer exists |
| Watcher | `watcher/`, on Cloudflare, every 5 minutes | Runs the checks, keeps the log, writes to Slack |
| Status page | https://status.andreileads.com | Now, the last 90 days, incidents, a page per day, `/status.json`, and the **Test now** button |
| Watcher's own check | `.github/workflows/check-watcher.yml`, once a day | If the watcher stops, writes to Slack by itself |

## When Slack writes

- **🔴 Something broke:** after two failures in a row, so 5 to 10 minutes after it starts. Checks that run every hour can take up to 65 minutes. Once per problem.
- **🟢 It works again:** once.
- **Every day at 15:00 (Spanish time):** always, whether it works or not. At 14:30 it builds a test website from `kit`; if the build is still going at 15:00, the message waits for it, until 15:20 at most.
- **🧪 Manual test:** when you press **Test now** on the status page. A second message arrives when the test website finishes.

## When a red alert arrives

1. Read the reason and «Meanwhile» in the message: that is how to keep working.
2. Open the status page. It shows since when, and what else fails.
3. Ask Claude to look, with the text of the alert. Claude prepares the repair; you publish it.
4. Wait for the green message. If it doesn't come, it is not fixed.

«Vercel's robot filter did not let the watcher look» is not a real failure until it lasts an hour.

## Rule for new features

**The check comes before the code.** For each new page, API, scheduled job or outside service:

1. Add an entry to `features.json` with `"status": "planned"`: what it covers, why it matters, level, tests, and how it is watched (`live`) or why it can't be (`noLive`).
2. Write its test and see it fail.
3. Write the feature and change the entry to `"active"`.
4. `node health/gate.ts && node --test health/__tests__/*.test.ts`

Levels: **1** stops the work or loses money (needs `backup`); **2** annoying, can wait a day; **3** nice to have.

A check never emails anyone, creates a lead, or writes anything in the app, Stripe or Zoho. A reason (`why`) is always our own text: never what the other side answered.

## Setup (once)

Never paste a value in a chat or in the code.

| Name | Where to paste it | What it is |
|---|---|---|
| `SLACK_WEBHOOK_URL` | Cloudflare **and** GitHub (`prospeccion` → Settings → Secrets and variables → Actions → Repository secrets) | The Slack address of the alerts channel |
| `SALUD_CLAVE` | Cloudflare **and** Vercel (`prospeccion`, Production; then redeploy) | A long random password, the same in both |
| `STRIPE_READ_KEY` | Cloudflare | Stripe restricted key, read only: Events, Webhook Endpoints, Payment Links, Promotion Codes |
| `GITHUB_TOKEN` | Cloudflare | Fine-grained token, only the `kit` repository, only Actions: read and write |
| `TEST_PASSWORD` | Cloudflare | A long password for the **Test now** button |

In Cloudflare, they go in the Worker → Settings → **Variables and Secrets**, type **Secret**. Not under Builds.

Cloudflare Worker: import this repository; production branch `main`; build command empty; deploy command `npx wrangler@4.173.1 deploy -c health/watcher/wrangler.jsonc`; builds of other branches off. The first deploy creates the database and the address `status.andreileads.com` (the domain must be in the same Cloudflare account).

The test website needs the secrets of `kit` too: see `docs/salud-workflow.md` there.

### Rehearsal

1. In the Worker, add the variable `SITE` = `https://prospeccion-two.vercel.app/rehearsal`. A red message marked REHEARSAL arrives in 10 to 15 minutes.
2. **Delete `SITE`.** A green one arrives within 5 to 10 minutes. While `SITE` exists, the real app is not watched.
3. In GitHub → Actions → Check the watcher → Run workflow. A hello arrives.

The rehearsal leaves nothing in the history.

## Limits

- Zoho: it proves that Zoho accepts the key and lets it send. It doesn't send an email, so it doesn't prove that one arrives.
- Stripe: it proves that links are on and messages get through. It doesn't make a payment.
- Screens behind the login are not opened. Their database and login are.
- The photo download from the PC is not watched: it only works with the PC on.
- If Slack is down, the alert waits and is sent later. The status page says so.
- GitHub's daily check can start hours late.
