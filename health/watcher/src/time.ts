const TZ = 'Europe/Madrid'
const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** Día (AAAA-MM-DD) y hora (HH:MM) de España. */
export function madrid(ms: number): { day: string; time: string } {
  const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

/** El día siguiente o anterior, sobre la fecha (sin horas: el cambio de hora no afecta). */
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** El instante en que empieza ese día en España. */
export function startOfDay(day: string): number {
  const utc = Date.parse(`${day}T00:00:00Z`)
  for (const h of [2, 1]) if (madrid(utc - h * 3_600_000).time === '00:00') return utc - h * 3_600_000
  return utc
}

export function duration(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  return h < 48 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} days`
}
