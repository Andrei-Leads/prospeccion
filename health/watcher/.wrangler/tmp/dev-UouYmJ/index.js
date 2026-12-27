var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// ../features.json
var features_default = {
  $comment: "Everything that matters and how it is watched. Rules in health/README.md.",
  site: "https://prospeccion-two.vercel.app",
  ignoredHosts: {
    "wa.me": "link that I press",
    "www.google.com": "link that I press",
    "meet.google.com": "example text",
    "docs.google.com": "link that I press",
    "dashboard.stripe.com": "link that I press",
    "buy.stripe.com": "link that I copy; stripe-links checks it",
    "billing.stripe.com": "link that I copy",
    "www.listarobinson.es": "link that I press",
    "negocio.es": "example text",
    "status.andreileads.com": "the watcher's own page"
  },
  features: [
    {
      id: "payments",
      name: "Stripe payments",
      group: "Payments",
      level: 1,
      why: "If it fails, a client pays and I don't know, or can't pay at all.",
      covers: [
        "api:/api/stripe/webhook",
        "service:api.stripe.com"
      ],
      tests: [
        "src/lib/__tests__/stripe-webhook-ruta.test.ts",
        "src/lib/__tests__/stripe-firma.test.ts",
        "src/lib/__tests__/stripe-eventos.test.ts",
        "src/lib/__tests__/salud.test.ts"
      ],
      live: [
        {
          id: "stripe-webhook",
          name: "The CRM listens to Stripe",
          type: "webhook",
          path: "/api/stripe/webhook",
          every: 5
        },
        {
          id: "stripe-errors",
          name: "The CRM records payments without errors",
          type: "health",
          part: "stripe",
          every: 60
        },
        {
          id: "stripe-delivery",
          name: "Stripe's messages reach the CRM",
          type: "stripe-delivery",
          every: 60
        },
        {
          id: "stripe-links",
          name: "Payment links and discounts are on",
          type: "stripe-links",
          every: 60,
          webhook: "https://prospeccion-two.vercel.app/api/stripe/webhook",
          links: [
            "plink_1UmFVKPWbSNeoAkn3Tbwm6G7",
            "plink_1UmFXrPWbSNeoAknXroxLOrl"
          ],
          codes: [
            "WEBINCLUIDA",
            "WEBREFERIDO"
          ]
        }
      ],
      backup: "Look at the payments in the Stripe dashboard. Stripe retries its messages for up to 3 days, so fix the CRM within that time.",
      status: "active"
    },
    {
      id: "website-build",
      name: "Building websites from Git",
      group: "Websites",
      level: 1,
      why: "If it fails, I can't turn a template into a website for a lead.",
      covers: [
        "service:api.github.com"
      ],
      tests: [
        "health/__tests__/watcher.test.ts"
      ],
      live: [
        {
          id: "kit-build",
          name: "A template becomes a website on Vercel",
          type: "kit",
          every: 1440,
          repo: "Andrei-Leads/kit",
          workflow: "salud.yml",
          at: "14:30"
        }
      ],
      backup: "Build the website on the PC from the kit folder with \xABpnpm build\xBB, or use another template.",
      status: "active"
    },
    {
      id: "app",
      name: "Prospecci\xF3n app",
      group: "App",
      level: 1,
      why: "If it fails, I can't work through my calls.",
      covers: [
        "web:/login",
        "web:/",
        "api:/api/menu"
      ],
      tests: [
        "src/lib/__tests__/salud.test.ts"
      ],
      live: [
        {
          id: "app-login",
          name: "The app opens",
          type: "page",
          path: "/login",
          match: 'type="password"',
          every: 5
        },
        {
          id: "app-database",
          name: "The app reads its database",
          type: "health",
          part: "bd",
          every: 5
        },
        {
          id: "app-private",
          name: "Nobody gets in without logging in",
          type: "private",
          every: 60,
          pages: [
            "/",
            "/llamar",
            "/clientes"
          ],
          apis: [
            "/api/menu",
            "/api/telefonos",
            "/api/clientes/menu",
            "/api/tickets"
          ]
        }
      ],
      backup: "In Vercel, open Deployments and promote the previous one. If Supabase is paused, restore it in its dashboard.",
      status: "active"
    },
    {
      id: "do-not-call",
      name: "Nobody I must not call",
      group: "App",
      level: 1,
      why: "Calling someone in Lista Robinson can bring a fine.",
      covers: [
        "web:/llamar",
        "web:/con-web",
        "function:robinson",
        "service:api.listarobinson.es"
      ],
      tests: [
        "src/lib/__tests__/salud.test.ts"
      ],
      live: [
        {
          id: "call-list",
          name: "The call list has nobody from Lista Robinson or \xABno llamar\xBB",
          type: "health",
          part: "cola",
          every: 60
        }
      ],
      backup: "Stop calling and check each number by hand at listarobinson.es.",
      status: "active"
    },
    {
      id: "leads",
      name: "Lead pages and notes",
      group: "App",
      level: 3,
      why: "Daily work screens.",
      covers: [
        "web:/buscar",
        "web:/negocio/[leadKey]",
        "web:/numeros",
        "web:/webs-mejorables",
        "api:/api/brief/[leadKey]",
        "api:/api/captura/[leadKey]",
        "api:/api/fotos",
        "api:/api/interaccion",
        "api:/api/marcar",
        "api:/api/notas",
        "api:/api/telefonos",
        "api:/api/web-mejorable"
      ],
      tests: [
        "src/lib/__tests__/horario.test.ts",
        "src/lib/__tests__/orden.test.ts",
        "src/lib/__tests__/telefono.test.ts",
        "src/lib/__tests__/toques.test.ts",
        "src/lib/__tests__/web-mejorable.test.ts",
        "src/lib/__tests__/investigacion.test.ts"
      ],
      noLive: "They need a login, and the watcher has no user. app-login and app-database cover the parts they share.",
      status: "active"
    },
    {
      id: "tickets",
      name: "Tickets",
      group: "App",
      level: 3,
      why: "Daily work screens.",
      covers: [
        "web:/tickets",
        "web:/tickets/[id]",
        "web:/tickets/cerrados",
        "web:/tickets/sin-web",
        "api:/api/tickets",
        "api:/api/tickets/[id]",
        "api:/api/tickets/cerrados",
        "api:/api/tickets/[id]/aviso-visto",
        "api:/api/tickets/[id]/email-contacto",
        "api:/api/tickets/[id]/email-editado",
        "api:/api/tickets/[id]/email-enviado",
        "api:/api/tickets/[id]/mover",
        "api:/api/tickets/[id]/mover-libre",
        "api:/api/tickets/[id]/sin-web",
        "api:/api/tickets/[id]/tareas"
      ],
      tests: [
        "src/lib/__tests__/tickets.test.ts"
      ],
      noLive: "They need a login, and the watcher has no user.",
      status: "active"
    },
    {
      id: "clients",
      name: "Clients",
      group: "App",
      level: 3,
      why: "Shows what Stripe sends.",
      covers: [
        "web:/clientes",
        "web:/clientes/[id]",
        "web:/clientes/ajustes",
        "web:/clientes/cobros",
        "web:/clientes/facturas",
        "web:/clientes/facturas/emitidas",
        "web:/clientes/impagos",
        "web:/clientes/lista",
        "web:/clientes/sin-asignar",
        "web:/clientes/webs",
        "api:/api/clientes/menu"
      ],
      tests: [
        "src/lib/__tests__/clientes-fusion.test.ts",
        "src/lib/__tests__/clientes-webhook.test.ts",
        "src/lib/__tests__/dinero.test.ts"
      ],
      noLive: "They need a login. The payments checks cover the data they show.",
      status: "active"
    },
    {
      id: "watcher",
      name: "The watcher itself",
      group: "Watcher",
      level: 1,
      why: "If it stops, silence looks like good news.",
      covers: [
        "api:/api/salud",
        "cron:check-watcher.yml",
        "cron:watcher",
        "service:hooks.slack.com"
      ],
      tests: [
        "health/__tests__/watcher.test.ts",
        "health/__tests__/gate.test.ts",
        "src/lib/__tests__/salud.test.ts"
      ],
      noLive: "It can't watch itself. The GitHub job check-watcher.yml opens its status page once a day.",
      backup: "Open the watcher in Cloudflare and look at its logs. Meanwhile, test by hand.",
      status: "active"
    }
  ]
};

// src/checks.ts
var LIMIT = 1e4;
var NotSetUp = class extends Error {
  static {
    __name(this, "NotSetUp");
  }
};
var challenged = /* @__PURE__ */ __name((r) => r.headers.get("x-vercel-mitigated") === "challenge", "challenged");
var BLOCKED = { ok: false, blocked: true, why: "Vercel's robot filter did not let the watcher look" };
var need = /* @__PURE__ */ __name((v, name) => {
  if (!v?.trim()) throw new NotSetUp(`${name} is missing`);
  return v.trim();
}, "need");
async function runCheck(c, env, site, fetch_, now) {
  const signal = AbortSignal.timeout(LIMIT);
  const get = /* @__PURE__ */ __name((url, init = {}) => fetch_(url, { redirect: "manual", signal, ...init, headers: { "User-Agent": "andrei-leads-watcher", ...init.headers } }), "get");
  try {
    switch (c.type) {
      case "page":
        return await page(c, site, get);
      case "private":
        return await privada(c, site, get);
      case "health":
        return await health(c, env, site, get);
      case "webhook":
        return await webhook(c, site, get);
      case "stripe-delivery":
        return await stripeDelivery(env, get, now);
      case "stripe-links":
        return await stripeLinks(c, env, get);
      default:
        return { ok: false, why: `unknown kind of check: ${c.type}` };
    }
  } catch (e) {
    if (e instanceof NotSetUp) return { ok: null, why: e.message };
    return { ok: false, why: signal.aborted ? "no answer in 10 seconds" : "the connection failed" };
  }
}
__name(runCheck, "runCheck");
async function page(c, site, get) {
  const r = await get(site + c.path);
  if (challenged(r)) return BLOCKED;
  if (r.status !== 200) return { ok: false, why: `it answers ${r.status}` };
  return new RegExp(c.match).test(await r.text()) ? { ok: true } : { ok: false, why: "it opens, but its key text is missing" };
}
__name(page, "page");
async function privada(c, site, get) {
  const all = await Promise.all([
    ...(c.pages ?? []).map(async (p) => {
      const r = await get(site + p);
      const ok = r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes("/login");
      return { p, r, ok };
    }),
    ...(c.apis ?? []).map(async (p) => {
      const r = await get(site + p);
      return { p, r, ok: r.status === 401 };
    })
  ]);
  await Promise.all(all.map(({ r }) => r.body?.cancel()));
  const bad = all.filter((x) => !x.ok && !challenged(x.r));
  if (bad.length) return { ok: false, why: `without a login, ${bad.map((x) => `${x.p} answers ${x.r.status}`).join(", ")}` };
  return all.some((x) => challenged(x.r)) ? BLOCKED : { ok: true };
}
__name(privada, "privada");
async function health(c, env, site, get) {
  const key = need(env.SALUD_CLAVE, "SALUD_CLAVE");
  const r = await get(`${site}/api/salud?parte=${c.part}`, { headers: { Authorization: `Bearer ${key}` } });
  if (challenged(r)) return BLOCKED;
  if (r.status === 401) return { ok: false, why: "the app does not accept SALUD_CLAVE" };
  if (r.status !== 200) return { ok: false, why: c.part === "zoho" ? "Zoho does not accept the key, or does not answer" : `the app answers ${r.status}` };
  const j = await r.json();
  if (j.ok === true) return { ok: true };
  const n = /* @__PURE__ */ __name((k) => Number(j[k]) || 0, "n");
  if (c.part === "cola") return { ok: false, why: `${n("robinson")} from Lista Robinson and ${n("noLlamar")} \xABno llamar\xBB in the call list` };
  if (c.part === "stripe") {
    if (j.secreto === false) return { ok: false, why: "STRIPE_WEBHOOK_SECRET is missing in Vercel" };
    if (j.modo !== "live") return { ok: false, why: "the app is in Stripe test mode" };
    return { ok: false, why: `${n("errores")} Stripe messages failed in the CRM in the last 3 days` };
  }
  return { ok: false, why: c.part === "zoho" ? "Zoho accepts the key, but without permission to send" : "the database has no leads" };
}
__name(health, "health");
async function webhook(c, site, get) {
  const r = await get(site + c.path, { method: "POST", body: "{}" });
  if (challenged(r)) return BLOCKED;
  const t = await r.text();
  if (r.status === 400 && t.includes("sin_cabecera")) return { ok: true };
  if (t.includes("sin_secreto")) return { ok: false, why: "STRIPE_WEBHOOK_SECRET is missing in Vercel" };
  return { ok: false, why: `it answers ${r.status} instead of its usual refusal` };
}
__name(webhook, "webhook");
async function stripe(env, get, path) {
  const key = need(env.STRIPE_READ_KEY, "STRIPE_READ_KEY");
  const r = await get(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${key}` } });
  if (!r.ok) {
    await r.body?.cancel();
    throw new StripeError(r.status === 401 || r.status === 403 ? "Stripe does not accept STRIPE_READ_KEY for this" : `Stripe answers ${r.status}`);
  }
  return r.json();
}
__name(stripe, "stripe");
var StripeError = class extends Error {
  static {
    __name(this, "StripeError");
  }
};
var orWhy = /* @__PURE__ */ __name(async (f) => {
  try {
    return await f();
  } catch (e) {
    if (e instanceof StripeError) return { ok: false, why: e.message };
    throw e;
  }
}, "orWhy");
var stripeDelivery = /* @__PURE__ */ __name((env, get, now) => orWhy(async () => {
  const s = Math.floor(now / 1e3);
  const j = await stripe(env, get, `events?delivery_success=false&limit=1&created[gte]=${s - 3 * 86400}&created[lte]=${s - 600}`);
  return j.data?.length === 0 ? { ok: true } : { ok: false, why: "Stripe could not deliver a message to the CRM in the last 3 days" };
}), "stripeDelivery");
var stripeLinks = /* @__PURE__ */ __name((c, env, get) => orWhy(async () => {
  const [hooks, links, codes] = await Promise.all([
    stripe(env, get, "webhook_endpoints?limit=100"),
    Promise.all((c.links ?? []).map((l) => stripe(env, get, `payment_links/${l}`))),
    Promise.all((c.codes ?? []).map((x) => stripe(env, get, `promotion_codes?active=true&limit=1&code=${x}`)))
  ]);
  const bad = [];
  if (!hooks.data?.some((h2) => h2.url === c.webhook && h2.status === "enabled")) bad.push("the CRM address is switched off in Stripe");
  links.forEach((l, i) => l.active === true || bad.push(`payment link ${i + 1} is switched off`));
  codes.forEach((x, i) => x.data?.length === 1 || bad.push(`the discount ${c.codes[i]} does not work`));
  return bad.length ? { ok: false, why: bad.join("; ") } : { ok: true };
}), "stripeLinks");
var gh = /* @__PURE__ */ __name((c, env, fetch_, path, init = {}) => fetch_(`https://api.github.com/repos/${c.repo}/actions/${path}`, {
  ...init,
  signal: AbortSignal.timeout(LIMIT),
  headers: {
    Authorization: `Bearer ${need(env.GITHUB_TOKEN, "GITHUB_TOKEN")}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "andrei-leads-watcher",
    "X-GitHub-Api-Version": "2026-03-10"
  }
}), "gh");
async function startBuild(c, env, fetch_) {
  try {
    const r = await gh(c, env, fetch_, `workflows/${c.workflow}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) });
    if (!r.ok) {
      await r.body?.cancel();
      return { ok: false, why: `GitHub did not start the test build (it answers ${r.status})` };
    }
    const id = Number((await r.json().catch(() => ({}))).workflow_run_id);
    return id > 0 ? id : { ok: false, why: "GitHub started the test build but did not say which one" };
  } catch (e) {
    return e instanceof NotSetUp ? { ok: null, why: e.message } : { ok: false, why: "GitHub does not answer" };
  }
}
__name(startBuild, "startBuild");
async function readBuild(c, env, fetch_, runId) {
  try {
    const r = await gh(c, env, fetch_, `runs/${runId}/jobs`);
    if (!r.ok) return null;
    const { jobs } = await r.json();
    if (!jobs.length || jobs.some((j) => j.status !== "completed")) return null;
    const bad = jobs.find((j) => j.conclusion !== "success");
    if (!bad) return { ok: true };
    const step = bad.steps?.find((s) => s.conclusion === "failure");
    return { ok: false, why: step ? `it stopped at step \xAB${step.name}\xBB` : `the test build ended as ${bad.conclusion}` };
  } catch {
    return null;
  }
}
__name(readBuild, "readBuild");

// src/slack.ts
var esc = /* @__PURE__ */ __name((s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), "esc");
async function send(webhook2, text, fetch_) {
  const url = webhook2?.trim();
  if (!url) return "SLACK_WEBHOOK_URL is missing";
  if (!url.startsWith("https://hooks.slack.com/")) return "SLACK_WEBHOOK_URL is not a Slack address";
  try {
    const r = await fetch_(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(1e4)
    });
    await r.body?.cancel();
    return r.ok ? null : `Slack refused the message (${r.status})`;
  } catch {
    return "Slack does not answer";
  }
}
__name(send, "send");

// src/types.ts
var emptyState = /* @__PURE__ */ __name(() => ({
  lastRun: 0,
  last: {},
  failing: {},
  incidents: [],
  fixed: [],
  pending: [],
  reportDay: "",
  buildDay: "",
  build: null,
  slackError: null
}), "emptyState");

// src/store.ts
var SCHEMA = [
  "CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS log (at INTEGER PRIMARY KEY, day TEXT NOT NULL, ms INTEGER NOT NULL, rehearsal INTEGER NOT NULL, manual INTEGER NOT NULL, results TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS log_day ON log (day)",
  "CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, runs INTEGER NOT NULL)",
  "INSERT OR IGNORE INTO state (key, value) VALUES ('lock', '0')"
];
var KEEP_DAYS = 400;
var setup = /* @__PURE__ */ __name((db) => db.batch(SCHEMA.map((s) => db.prepare(s))), "setup");
async function load(db, key) {
  const r = await db.prepare("SELECT value FROM state WHERE key = ?").bind(key).first();
  return r ? { ...emptyState(), ...JSON.parse(r.value) } : null;
}
__name(load, "load");
async function lock(db, now) {
  const r = await db.prepare("UPDATE state SET value = ? WHERE key = 'lock' AND CAST(value AS INTEGER) < ?").bind(String(now), now - 12e4).run();
  return r.meta.changes === 1;
}
__name(lock, "lock");
var unlock = /* @__PURE__ */ __name((db) => db.prepare("UPDATE state SET value = '0' WHERE key = 'lock'").run(), "unlock");
var put = /* @__PURE__ */ __name((db, key, s) => db.prepare("INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(key, JSON.stringify(s)), "put");
async function save(db, key, s, run) {
  const rehearsal = key === "rehearsal";
  const w = [
    put(db, key, s),
    db.prepare("INSERT OR REPLACE INTO log (at, day, ms, rehearsal, manual, results) VALUES (?, ?, ?, ?, ?, ?)").bind(run.at, run.day, run.ms, rehearsal ? 1 : 0, run.manual ? 1 : 0, JSON.stringify(run.results))
  ];
  if (!rehearsal) w.push(db.prepare("INSERT INTO days (day, runs) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET runs = runs + 1").bind(run.day));
  await db.batch(w);
}
__name(save, "save");
var endRehearsal = /* @__PURE__ */ __name((db) => db.prepare("DELETE FROM state WHERE key = 'rehearsal'").run(), "endRehearsal");
var forgetOld = /* @__PURE__ */ __name((db, now) => db.prepare("DELETE FROM log WHERE at < ?").bind(now - KEEP_DAYS * 864e5).run(), "forgetOld");
var days = /* @__PURE__ */ __name(async (db, from) => (await db.prepare("SELECT day, runs FROM days WHERE day >= ? ORDER BY day").bind(from).all()).results, "days");
var logOf = /* @__PURE__ */ __name(async (db, day) => (await db.prepare("SELECT * FROM log WHERE day = ? AND rehearsal = 0 ORDER BY at").bind(day).all()).results, "logOf");

// src/time.ts
var TZ = "Europe/Madrid";
var fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
function madrid(ms) {
  const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
__name(madrid, "madrid");
var addDays = /* @__PURE__ */ __name((day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10), "addDays");
function startOfDay(day) {
  const utc = Date.parse(`${day}T00:00:00Z`);
  for (const h2 of [2, 1]) if (madrid(utc - h2 * 36e5).time === "00:00") return utc - h2 * 36e5;
  return utc;
}
__name(startOfDay, "startOfDay");
function duration(ms) {
  const m = Math.max(1, Math.round(ms / 6e4));
  if (m < 60) return `${m} min`;
  const h2 = Math.floor(m / 60);
  return h2 < 48 ? `${h2} h ${m % 60} min` : `${Math.floor(h2 / 24)} days`;
}
__name(duration, "duration");

// src/run.ts
var STATUS_PAGE = "https://status.andreileads.com";
var REPORT_AT = "15:00";
var REPORT_LATEST = "15:20";
var MIN = 6e4;
var BUILD_LIMIT = 40 * MIN;
var KEEP_INCIDENTS = 400 * 1440 * MIN;
var checksOf = /* @__PURE__ */ __name((list) => list.features.flatMap((f) => f.live ?? []), "checksOf");
function note(s, id, r, now) {
  if (r.ok === null && typeof s.last[id]?.ok === "boolean") r = { ...r, ok: false };
  s.last[id] = { at: now, ok: r.ok, ...r.why ? { why: r.why } : {} };
  const f = s.failing[id];
  if (r.ok === false) {
    if (!f) {
      s.failing[id] = { since: now, times: r.blocked ? 0 : 1, why: r.why ?? "", told: false, blocked: Boolean(r.blocked), real: false };
      return;
    }
    if (!r.blocked) {
      f.times++;
      f.blocked = false;
      f.why = r.why ?? "";
      if (f.times >= 2 && now - f.since >= 4 * MIN) f.real = true;
    } else if (f.blocked && now - f.since >= 60 * MIN) {
      f.real = true;
    }
    return;
  }
  if (!f) return;
  if (f.real) {
    const i = { id, since: f.since, until: now, why: f.why };
    s.incidents.push(i);
    if (f.told) s.fixed.push(i);
  }
  delete s.failing[id];
}
__name(note, "note");
async function build(s, c, env, d, manual, out) {
  const now = d.now();
  const { day, time } = madrid(now);
  const done = /* @__PURE__ */ __name((r) => {
    out[c.id] = r;
    note(s, c.id, r, now);
  }, "done");
  const start = /* @__PURE__ */ __name(async (attempt, byHand) => {
    const r = await startBuild(c, env, d.fetch);
    if (typeof r === "number") {
      s.build = { day, startedAt: now, runId: r, attempt, manual: byHand };
      if (time >= c.at) s.buildDay = day;
      return;
    }
    s.build = null;
    done(r);
    if (time >= c.at) s.buildDay = s.last[c.id].ok === null || s.failing[c.id]?.real ? day : "";
    if (byHand) s.pending.push(`\u{1F9EA} Manual test of the website build: ${r.ok === null ? "not set up yet" : "it failed"} (${esc(r.why ?? "")})`);
  }, "start");
  if (s.build) {
    if (manual) s.build.manual = true;
    const b = s.build;
    const r = await readBuild(c, env, d.fetch, b.runId) ?? (now - b.startedAt > BUILD_LIMIT ? { ok: false, why: "the test build did not finish in 40 minutes" } : null);
    if (!r) return;
    s.build = null;
    done(r);
    if (r.ok === false && b.attempt === 1 && !s.failing[c.id].real) return start(2, b.manual);
    if (b.manual) s.pending.push(r.ok ? `\u{1F9EA} Manual test of the website build: it works. It took ${duration(now - b.startedAt)}.` : `\u{1F9EA} Manual test of the website build: it failed, ${esc(r.why ?? "")}`);
    return;
  }
  if (manual || s.buildDay !== day && time >= c.at) await start(1, manual);
}
__name(build, "build");
var line = /* @__PURE__ */ __name((list, id, why, since, now) => {
  const f = list.features.find((x) => x.live?.some((l) => l.id === id));
  const name = f?.live?.find((l) => l.id === id)?.name ?? id;
  return `\u2022 *${esc(name)}* \u2014 ${esc(why)}. Since ${madrid(since).time} (${duration(now - since)}).${f?.backup ? `
   _Meanwhile:_ ${esc(f.backup)}` : ""}`;
}, "line");
var nameOf = /* @__PURE__ */ __name((list, id) => checksOf(list).find((c) => c.id === id)?.name ?? id, "nameOf");
function report(list, s, now) {
  const all = checksOf(list);
  const real = Object.entries(s.failing).filter(([, f]) => f.real);
  const maybe = Object.entries(s.failing).filter(([, f]) => !f.real);
  const missing = all.filter((c) => !s.last[c.id] || s.last[c.id].ok === null);
  const fixed = s.incidents.filter((i) => i.until > now - 1440 * MIN);
  const good = all.length - real.length - maybe.length - missing.length;
  const out = [
    real.length ? `\u{1F534} *${real.length} of ${all.length} checks are failing*` : maybe.length || missing.length ? `\u{1F7E1} *${good} of ${all.length} checks work*` : `\u2705 *Everything works* (${all.length} checks)`
  ];
  for (const [id, f] of real) out.push(line(list, id, f.why, f.since, now));
  for (const [id, f] of maybe) out.push(`\u2022 *${esc(nameOf(list, id))}* \u2014 ${f.blocked ? "could not look" : "failed once"}, checking again. I'll write if it is real.`);
  for (const c of missing) out.push(`\u2022 *${esc(c.name)}* \u2014 not checked yet${s.last[c.id]?.why ? `: ${esc(s.last[c.id].why)}` : ""}.`);
  for (const i of fixed) out.push(`\u2022 Broke and got fixed: ${esc(nameOf(list, i.id))}, ${duration(i.until - i.since)}.`);
  if (s.build) out.push("\u2022 The website build is still running. I'll write if it fails.");
  out.push(`<${STATUS_PAGE}|Status page>`);
  return out.join("\n");
}
__name(report, "report");
async function tell(s, env, d, rehearsal, daily) {
  const now = d.now();
  const tag = rehearsal ? "\u{1F3AD} REHEARSAL \xB7 " : "";
  const say = /* @__PURE__ */ __name(async (text) => {
    s.slackError = await send(env.SLACK_WEBHOOK_URL, text, d.fetch);
    return s.slackError === null;
  }, "say");
  const red = Object.entries(s.failing).filter(([, f]) => f.real && !f.told);
  if (red.length) {
    const t = `<!channel> \u{1F534} ${tag}*Something important is broken*
${red.map(([id, f]) => line(d.list, id, f.why, f.since, now)).join("\n")}
<${STATUS_PAGE}|Status page>`;
    if (await say(t)) for (const [, f] of red) f.told = true;
  }
  if (s.fixed.length) {
    const t = `\u{1F7E2} ${tag}*It works again*
${s.fixed.map((i) => `\u2022 *${esc(nameOf(d.list, i.id))}* \u2014 it was broken for ${duration(i.until - i.since)}.`).join("\n")}`;
    if (await say(t)) s.fixed = [];
  }
  while (s.pending.length && await say(s.pending[0])) s.pending.shift();
  if (daily && await say(daily)) s.reportDay = madrid(now).day;
  if (!env.SLACK_WEBHOOK_URL?.trim()) s.slackError = "SLACK_WEBHOOK_URL is missing";
  else if (s.slackError === "SLACK_WEBHOOK_URL is missing") s.slackError = null;
}
__name(tell, "tell");
async function pass(env, d, manual = false) {
  await setup(env.DB);
  if (!await lock(env.DB, d.now())) {
    if (manual) return null;
    await d.wait(2e4);
    if (!await lock(env.DB, d.now())) return null;
  }
  try {
    return await locked(env, d, manual);
  } finally {
    await unlock(env.DB);
  }
}
__name(pass, "pass");
async function locked(env, d, manual) {
  const now = d.now();
  const { day, time } = madrid(now);
  const rehearsal = Boolean(env.SITE?.trim());
  const site = (env.SITE?.trim() || d.list.site).replace(/\/$/, "");
  const s = await load(env.DB, rehearsal ? "rehearsal" : "main") ?? emptyState();
  const checks = checksOf(d.list);
  const ids = new Set(checks.map((c) => c.id));
  for (const k of Object.keys(s.failing)) if (!ids.has(k)) delete s.failing[k];
  for (const k of Object.keys(s.last)) if (!ids.has(k)) delete s.last[k];
  s.incidents = s.incidents.filter((i) => i.until > now - KEEP_INCIDENTS);
  const practice = rehearsal ? null : await load(env.DB, "rehearsal");
  const reportDue = !rehearsal && time >= REPORT_AT && s.reportDay !== day;
  const own = /* @__PURE__ */ __name((c) => c.type !== "kit" && !(rehearsal && c.type.startsWith("stripe-")), "own");
  const due = checks.filter(own).filter(
    (c) => manual || reportDue || !s.last[c.id] || s.failing[c.id] || practice?.failing[c.id] || now - s.last[c.id].at >= c.every * MIN - 2 * MIN
  );
  const results = {};
  await Promise.all(due.map(async (c) => {
    results[c.id] = await runCheck(c, env, site, d.fetch, now);
  }));
  for (const c of due) note(s, c.id, results[c.id], now);
  const kit = checks.find((c) => c.type === "kit");
  if (kit && !rehearsal) await build(s, kit, env, d, manual, results);
  const daily = reportDue && (!s.build || time >= REPORT_LATEST) ? report(d.list, s, now) : null;
  if (daily) await forgetOld(env.DB, now);
  if (manual) {
    const bad = due.filter((c) => results[c.id].ok !== true);
    s.pending.push(
      `\u{1F9EA} ${rehearsal ? "REHEARSAL \xB7 " : ""}*Manual test:* ${due.length - bad.length} of ${due.length} quick checks work.` + bad.map((c) => `
\u2022 *${esc(c.name)}* \u2014 ${esc(results[c.id].why ?? "")}`).join("") + (s.build ? "\nThe website build has started. I'll write when it finishes, in 5 to 15 minutes." : "")
    );
  }
  await tell(s, env, d, rehearsal, daily);
  if (practice) await closePractice(practice, results, env, d, now);
  s.lastRun = now;
  await save(env.DB, rehearsal ? "rehearsal" : "main", s, { at: now, day, ms: d.now() - now, manual, results });
  return { state: s, results, rehearsal };
}
__name(locked, "locked");
async function closePractice(p, results, env, d, now) {
  const told = Object.entries(p.failing).filter(([, f]) => f.told);
  if (told.some(([id]) => results[id] && results[id].ok !== true)) return;
  if (told.length) {
    const t = `\u{1F7E2} \u{1F3AD} REHEARSAL OVER \xB7 *It works again*
${told.map(([id, f]) => `\u2022 *${esc(nameOf(d.list, id))}* \u2014 ${duration(now - f.since)}.`).join("\n")}
The watcher looks at the real site again.`;
    if (await send(env.SLACK_WEBHOOK_URL, t, d.fetch) !== null) return;
  }
  await endRehearsal(env.DB);
}
__name(closePractice, "closePractice");

// src/page.ts
var h = /* @__PURE__ */ __name((v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "h");
var STOPPED = 30 * 6e4;
function overview(list, s, practice, now, slackSet) {
  const lastRun = Math.max(s?.lastRun ?? 0, practice?.lastRun ?? 0);
  const rehearsal = (practice?.lastRun ?? 0) > (s?.lastRun ?? 0);
  const slackError = slackSet ? (rehearsal ? practice : s)?.slackError ?? null : "SLACK_WEBHOOK_URL is missing";
  const v = /* @__PURE__ */ __name((overall, sentence, status = 200) => ({ overall, sentence, status, now, lastRun, rehearsal, slackError }), "v");
  if (now - lastRun > STOPPED) return v("down", lastRun ? `The watcher stopped ${duration(now - lastRun)} ago` : "The watcher has not run yet", 503);
  if (slackError) return v("down", `Slack alerts don't work: ${slackError}`, 503);
  if (rehearsal) return v("warn", "Rehearsal: the real site is not being watched");
  const real = Object.values(s.failing).filter((f) => f.real).length;
  if (real) return v("bad", real === 1 ? "1 thing is broken" : `${real} things are broken`);
  const missing = list.features.flatMap((f) => f.live ?? []).filter((c) => s.last[c.id]?.ok == null).length;
  if (missing) return v("warn", `${missing} ${missing === 1 ? "check has" : "checks have"} not run yet`);
  if (Object.keys(s.failing).length) return v("warn", "Something failed once. Checking again");
  return v("ok", "Everything works");
}
__name(overview, "overview");
function downtime(s, id, daysWithData, today, n, now) {
  const spans = s.incidents.filter((i) => i.id === id).map((i) => [i.since, i.until]);
  if (s.failing[id]?.real) spans.push([s.failing[id].since, now]);
  return Array.from({ length: n }, (_, k) => {
    const day = addDays(today, k - n + 1);
    if (!daysWithData.has(day)) return { day, min: null };
    if (!spans.length) return { day, min: 0 };
    const [a, b] = [startOfDay(day), startOfDay(addDays(day, 1))];
    const ms = spans.reduce((t, [x, y]) => t + Math.max(0, Math.min(y, b) - Math.max(x, a)), 0);
    return { day, min: Math.ceil(ms / 6e4) };
  });
}
__name(downtime, "downtime");
function uptime(bars2) {
  const known = bars2.filter((b) => b.min !== null);
  if (!known.length) return "no data";
  const down = known.reduce((t, b) => t + b.min, 0);
  return down ? `${(Math.floor((1 - down / (known.length * 1440)) * 1e4) / 100).toFixed(2)}%` : "100%";
}
__name(uptime, "uptime");
var ICON = {
  ok: '<svg class="i ok" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M4.8 8.3 7 10.5l4.2-4.8"/></svg>',
  bad: '<svg class="i bad" viewBox="0 0 16 16" aria-hidden="true"><path class="f" d="M5 1h6l4 4v6l-4 4H5l-4-4V5z"/><path d="m5.5 5.5 5 5m0-5-5 5"/></svg>',
  warn: '<svg class="i warn" viewBox="0 0 16 16" aria-hidden="true"><path class="f" d="M8 1 15.5 14.5H.5z"/><path d="M8 6v4m0 2v.2"/></svg>',
  none: '<svg class="i none" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/></svg>'
};
var CSS = `:root{color-scheme:light dark;--bg:#fbfaf8;--card:#fff;--ink:#1d1a16;--soft:#655f57;--line:#e4dfd8;--ok:#1a7f4b;--bad:#c22f24;--warn:#a86200;--none:#c9c3ba}
@media(prefers-color-scheme:dark){:root{--bg:#141210;--card:#1d1a17;--ink:#f1ede7;--soft:#aaa298;--line:#35302a;--ok:#45b97c;--bad:#f0665a;--warn:#e5a13a;--none:#4b453d}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:32px 16px 64px}
h1{font-size:26px;line-height:1.2;margin:0;display:flex;gap:12px;align-items:center;text-wrap:balance}h1 .i{width:30px;height:30px}h2{font-size:16px;margin:36px 0 10px}p{margin:8px 0}.soft{color:var(--soft);font-size:14px}a{color:inherit;text-underline-offset:3px}
.i{width:18px;height:18px;flex:none;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.i.ok circle{fill:var(--ok)}.i.ok path,.i.bad path,.i.warn path{stroke:var(--bg)}.i.bad .f{fill:var(--bad);stroke:none}.i.warn .f{fill:var(--warn);stroke:none}.i.none circle{stroke:var(--soft);stroke-dasharray:2 3}
details,.box{background:var(--card);border:1px solid var(--line);border-radius:10px;margin:8px 0}summary{display:flex;gap:10px;align-items:center;padding:14px 16px;cursor:pointer;font-weight:600;list-style:none}summary::-webkit-details-marker{display:none}summary::after{content:"+";margin-left:auto;color:var(--soft);font-weight:400}details[open]>summary::after{content:"\u2013"}
.c{padding:12px 16px;border-top:1px solid var(--line)}.c b{font-weight:500}.r{display:flex;gap:10px;align-items:baseline}.r .i{align-self:center}.r .soft{margin-left:auto;white-space:nowrap;font-variant-numeric:tabular-nums}
.why{color:var(--bad);margin:4px 0 0 28px;font-size:15px}.why.w{color:var(--warn)}.why.n{color:var(--soft)}.bars{display:block;width:100%;height:26px;margin-top:10px}.bars .o{fill:var(--ok)}.bars .x{fill:var(--bad)}.bars .n{fill:var(--none)}
.box{padding:14px 16px}form{display:flex;gap:8px;flex-wrap:wrap}input,button{font:inherit;padding:10px 14px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:inherit}input{flex:1 1 180px;min-width:0}button{background:var(--ink);color:var(--bg);border-color:var(--ink);font-weight:600;cursor:pointer}:focus-visible{outline:2px solid var(--warn);outline-offset:2px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:8px 6px;border-top:1px solid var(--line);vertical-align:top}th{color:var(--soft);font-weight:500;border:0}.v{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`;
var doc = /* @__PURE__ */ __name((title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${h(title)}</title><link rel="icon" href="data:,"><style>${CSS}</style></head><body><main>${body}</main></body></html>`, "doc");
var bars = /* @__PURE__ */ __name((b) => `<svg class="bars" viewBox="0 0 ${b.length * 4 - 1} 26" preserveAspectRatio="none" role="img" aria-label="Last ${b.length} days: ${uptime(b)} working">${b.map((d, i) => d.min === null ? `<rect class="n" x="${i * 4}" y="20" width="3" height="6"/>` : d.min ? `<rect class="x" x="${i * 4}" y="0" width="3" height="26"/>` : `<rect class="o" x="${i * 4}" y="8" width="3" height="18"/>`).join("")}</svg>`, "bars");
var when = /* @__PURE__ */ __name((ms) => {
  const m = madrid(ms);
  return `${m.day} ${m.time}`;
}, "when");
function statusPage(list, state, v, dayRows) {
  const s = state;
  const withData = new Set(dayRows.map((d) => d.day));
  const today = madrid(v.now).day;
  const stale = v.overall === "down" && v.now - v.lastRun > STOPPED;
  const row = /* @__PURE__ */ __name((c) => {
    const f = s?.failing[c.id];
    const l = s?.last[c.id];
    const k = stale || !l || l.ok === null ? "none" : f?.real ? "bad" : f ? "warn" : "ok";
    const b = s ? downtime(s, c.id, withData, today, 90, v.now) : [];
    const why = f ? `<p class="why${f.real ? "" : " w"}">${f.real ? "" : "Failed once, checking again: "}${h(f.why)}. Since ${when(f.since)}.</p>` : l?.ok === null ? `<p class="why n">Not set up: ${h(l.why ?? "")}</p>` : "";
    const say = { ok: "works", bad: "broken", warn: "checking again", none: "no data" }[k];
    return `<div class="c"><div class="r">${ICON[k]}<b>${h(c.name)}</b><span class="v">${say}</span><span class="soft">${l ? h(madrid(l.at).time) : "\u2013"}</span></div>${why}${b.length ? bars(b) : ""}<p class="soft">${b.length ? `${uptime(b)} in 90 days \xB7 ` : ""}checked ${c.every === 5 ? "every 5 minutes" : c.every === 60 ? "every hour" : `every day at ${h(c.at ?? "")}`}</p></div>`;
  }, "row");
  const groups = list.features.filter((f) => f.live?.length).map((f) => {
    const real = f.live.some((c) => s?.failing[c.id]?.real);
    const maybe = f.live.some((c) => s?.failing[c.id]);
    const none = stale || f.live.some((c) => s?.last[c.id]?.ok == null);
    const k = real ? "bad" : none ? "none" : maybe ? "warn" : "ok";
    return { rank: { bad: 0, warn: 1, none: 2, ok: 3 }[k], html: `<details${real ? " open" : ""}><summary>${ICON[k]}${h(f.name)}</summary>${f.live.map(row).join("")}${real && f.backup ? `<div class="c"><b>Meanwhile:</b> ${h(f.backup)}</div>` : ""}</details>` };
  }).sort((a, b) => a.rank - b.rank);
  const since = v.now - 14 * 864e5;
  const names = new Map(list.features.flatMap((f) => f.live ?? []).map((c) => [c.id, c.name]));
  const incidents = (s?.incidents ?? []).filter((i) => i.until > since).sort((a, b) => b.since - a.since);
  const icon = v.overall === "ok" ? ICON.ok : v.overall === "warn" ? ICON.warn : ICON.bad;
  const dayLinks = dayRows.slice(-14).reverse().map((d) => `<a href="/${d.day}">${d.day.slice(5)}</a>`).join(" \xB7 ");
  return doc(`${v.sentence} \xB7 Andrei Leads`, `<h1>${icon}<span>${h(v.sentence)}</span></h1>
<p class="soft">Last run: ${v.lastRun ? when(v.lastRun) : "never"} (Spanish time).${s?.build ? " A test website is being built now." : ""}</p>
${groups.map((g) => g.html).join("")}
<h2>Test now</h2><div class="box"><form method="post" action="/test"><label class="v" for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" placeholder="Password" required><button>Test everything</button></form><p class="soft">Runs every check, builds a test website and sends the result to Slack.</p></div>
<h2>Incidents, last 14 days</h2>${incidents.length ? `<table><tr><th>What</th><th>When</th><th>Lasted</th></tr>${incidents.map((i) => `<tr><td>${h(names.get(i.id) ?? i.id)}<br><span class="soft">${h(i.why)}</span></td><td>${when(i.since)}</td><td>${duration(i.until - i.since)}</td></tr>`).join("")}</table>` : '<p class="soft">None.</p>'}
<h2>Log by day</h2><p class="soft">${dayLinks || "No data yet."}</p>`);
}
__name(statusPage, "statusPage");
function dayLog(list, day, rows) {
  const names = new Map(list.features.flatMap((f) => f.live ?? []).map((c) => [c.id, c.name]));
  const n = new Map([...names.keys()].map((id) => [id, { ok: 0, failed: 0 }]));
  const failures = [];
  for (const r of rows) {
    for (const [id, x] of Object.entries(JSON.parse(r.results))) {
      const t = n.get(id) ?? { ok: 0, failed: 0 };
      n.set(id, t);
      if (x.ok) t.ok++;
      else if (x.ok === false) {
        t.failed++;
        failures.push({ at: madrid(r.at).time, id, why: x.why ?? "" });
      }
    }
  }
  return { day, runs: rows.length, checks: [...n].map(([id, t]) => ({ id, name: names.get(id) ?? id, ...t })), failures };
}
__name(dayLog, "dayLog");
var dayPage = /* @__PURE__ */ __name((d) => doc(`${d.day} \xB7 Andrei Leads`, `<p><a href="/">\u2190 Status</a></p><h1>${h(d.day)}</h1><p class="soft">${d.runs} runs of the watcher.</p>
<table><tr><th>Check</th><th>Worked</th><th>Failed</th></tr>${d.checks.map((c) => `<tr><td>${h(c.name)}</td><td>${c.ok}</td><td>${c.failed}</td></tr>`).join("")}</table>
<h2>Failures</h2>${d.failures.length ? `<table><tr><th>Time</th><th>What</th></tr>${d.failures.map((f) => `<tr><td>${h(f.at)}</td><td>${h(d.checks.find((c) => c.id === f.id)?.name ?? f.id)}<br><span class="soft">${h(f.why)}</span></td></tr>`).join("")}</table>` : '<p class="soft">None.</p>'}`), "dayPage");
var testPage = /* @__PURE__ */ __name((list, results, building) => doc("Test \xB7 Andrei Leads", `<p><a href="/">\u2190 Status</a></p>${results ? `<h1>Test done</h1><p class="soft">${building ? "The test website is being built. Slack will tell you when it finishes, in 5 to 15 minutes." : "The result is in Slack too."}</p><table>${Object.entries(results).map(([id, r]) => `<tr><td>${r.ok ? ICON.ok : r.ok === null ? ICON.none : ICON.bad}</td><td>${h(list.features.flatMap((f) => f.live ?? []).find((c) => c.id === id)?.name ?? id)}<br><span class="soft">${r.ok ? "Works" : h(r.why ?? "")}</span></td></tr>`).join("")}</table>` : "<h1>Another test is running</h1><p>Try again in two minutes.</p>"}`), "testPage");

// src/web.ts
var HEAD = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
};
var html = /* @__PURE__ */ __name((body, status = 200) => new Response(body, { status, headers: { ...HEAD, "Content-Type": "text/html; charset=utf-8" } }), "html");
var json = /* @__PURE__ */ __name((body, status = 200) => new Response(JSON.stringify(body, null, 2), { status, headers: { ...HEAD, "Content-Type": "application/json" } }), "json");
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
__name(same, "same");
async function handle(req, env, d) {
  const { pathname } = new URL(req.url);
  if (pathname === "/test") {
    if (req.method !== "POST") return html(doc("Test", '<p><a href="/">\u2190 Status</a></p>'), 405);
    const given = String((await req.formData().catch(() => new FormData())).get("password") ?? "");
    const want = env.TEST_PASSWORD?.trim();
    if (!want || !await same(given.trim(), want)) {
      return html(doc("Test \xB7 Andrei Leads", `<p><a href="/">\u2190 Status</a></p><h1>${want ? "Wrong password" : "TEST_PASSWORD is missing in Cloudflare"}</h1>`), 403);
    }
    const r = await pass(env, d, true);
    return html(testPage(d.list, r?.results ?? null, Boolean(r?.state.build)), r ? 200 : 409);
  }
  if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "method" }, 405);
  if (pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: HEAD });
  const day = pathname.match(/^\/(\d{4}-\d{2}-\d{2})(\.json)?$/);
  if (pathname !== "/" && pathname !== "/status.json" && !day) return html(doc("Not found", '<h1>Not found</h1><p><a href="/">Status</a></p>'), 404);
  await setup(env.DB);
  if (day) {
    const l = dayLog(d.list, day[1], await logOf(env.DB, day[1]));
    return day[2] ? json(l) : html(dayPage(l));
  }
  const now = d.now();
  const [s, practice, rows] = await Promise.all([load(env.DB, "main"), load(env.DB, "rehearsal"), days(env.DB, addDays(madrid(now).day, -89))]);
  const v = overview(d.list, s, practice, now, Boolean(env.SLACK_WEBHOOK_URL?.trim()));
  if (pathname === "/") return html(statusPage(d.list, s, v, rows), v.status);
  return json({
    ok: v.overall === "ok",
    state: v.overall,
    sentence: v.sentence,
    lastRun: v.lastRun ? new Date(v.lastRun).toISOString() : null,
    rehearsal: v.rehearsal,
    slackError: v.slackError,
    checks: d.list.features.flatMap((f) => (f.live ?? []).map((c) => ({ id: c.id, name: c.name, ok: s?.last[c.id]?.ok ?? null, at: s?.last[c.id] ? new Date(s.last[c.id].at).toISOString() : null, why: s?.last[c.id]?.why ?? null, broken: s?.failing[c.id]?.real ?? false })))
  }, v.status);
}
__name(handle, "handle");

// src/index.ts
var deps = {
  list: features_default,
  fetch: /* @__PURE__ */ __name((u, i) => fetch(u, i), "fetch"),
  now: /* @__PURE__ */ __name(() => Date.now(), "now"),
  wait: /* @__PURE__ */ __name((ms) => new Promise((r) => setTimeout(r, ms)), "wait")
};
var watcher = {
  async scheduled(_, env) {
    await pass(env, deps);
  },
  fetch: /* @__PURE__ */ __name((req, env) => handle(req, env, deps), "fetch")
};
var src_default = watcher;

// ../../../../../root/.npm/_npx/1bbd4feae803c2bb/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../../root/.npm/_npx/1bbd4feae803c2bb/node_modules/wrangler/templates/middleware/middleware-scheduled.ts
var scheduled = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  const url = new URL(request.url);
  if (url.pathname === "/__scheduled") {
    const cron = url.searchParams.get("cron") ?? "";
    await middlewareCtx.dispatch("scheduled", { cron });
    return new Response("Ran scheduled event");
  }
  const resp = await middlewareCtx.next(request, env);
  if (request.headers.get("referer")?.endsWith("/__scheduled") && url.pathname === "/favicon.ico" && resp.status === 500) {
    return new Response(null, { status: 404 });
  }
  return resp;
}, "scheduled");
var middleware_scheduled_default = scheduled;

// ../../../../../root/.npm/_npx/1bbd4feae803c2bb/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-HCuNdU/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_scheduled_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../../../../../root/.npm/_npx/1bbd4feae803c2bb/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-HCuNdU/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
