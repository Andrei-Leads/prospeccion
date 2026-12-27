/** El vigilante de Andrei Leads (Cloudflare Worker). Ver `health/README.md`. */

import list from '../../features.json' with { type: 'json' }
import { pass, type Deps } from './run.ts'
import type { Env, List } from './types.ts'
import { handle } from './web.ts'

const deps: Deps = {
  list: list as unknown as List,
  fetch: (u, i) => fetch(u, i),
  now: () => Date.now(),
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
}

const watcher = {
  async scheduled(_: unknown, env: Env) {
    await pass(env, deps)
  },
  fetch: (req: Request, env: Env) => handle(req, env, deps),
}
export default watcher
