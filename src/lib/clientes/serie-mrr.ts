/**
 * Consulta del gráfico «MRR a fin de mes» (12 meses) de «Resumen». Aparte de
 * `consultas.ts` para poder probarla contra un Postgres sin Next.
 *
 * Mismas exclusiones que la cifra del MRR: ni «Sin asignar»
 * (`asignacion = 'pendiente'`) ni clientes sustituidos (`sustituido_por`).
 * $1 = `livemode`.
 */
export const SQL_SERIE_MRR = `WITH meses AS (
         SELECT generate_series(
                  date_trunc('month', now() AT TIME ZONE 'Europe/Madrid') - interval '11 months',
                  date_trunc('month', now() AT TIME ZONE 'Europe/Madrid'),
                  interval '1 month') AS m)
       SELECT to_char(m, 'YYYY-MM') AS mes,
              coalesce((SELECT sum(c.cuota) FROM public.clientes c
                         WHERE c.livemode = $1 AND c.cuota IS NOT NULL AND c.estado <> 'pago_unico'
                           AND c.asignacion <> 'pendiente' AND c.sustituido_por IS NULL
                           AND c.alta_at < ((m + interval '1 month') AT TIME ZONE 'Europe/Madrid')
                           AND (c.baja_at IS NULL OR c.baja_at >= ((m + interval '1 month') AT TIME ZONE 'Europe/Madrid'))),
                       0) AS mrr
         FROM meses ORDER BY m`
