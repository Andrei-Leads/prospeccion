/**
 * Pruebas del kanban de tickets. Lo que se protege: que el espejo de los
 * movimientos sea el mismo que la base (ni uno más: un botón que la base
 * rechaza es un error en la cara de Ysst), que un cerrado no se reabra, que
 * «Llamar» llegue el día laborable que toca y que el comando copiado sea
 * exactamente el que espera Claude Code.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CIERRES_TABLERO,
  componerEmailMd,
  normalizarEmailContacto,
  partesEmail,
  tieneLineaDeBaja,
  textoParaEnviar,
  PIE_PROTECCION_DATOS,
  validarEdicionEmail,
  COLUMNAS,
  destinosLibres,
  esCierreTablero,
  tareaEncaja,
  ETAPAS,
  ETAPAS_CERRADAS,
  actorValido,
  comandoAnalizar,
  diaLlamar,
  diaMadrid,
  diasLaborablesEntre,
  movimientosDesde,
  esEtapaManual,
  movimientosManuales,
  transicionPermitida,
  traducirErrorTicket,
} from '../tickets.ts'

test('columnas: las 8 abiertas, en el orden del tablero', () => {
  assert.deepEqual(
    COLUMNAS.map((c) => c.etapa),
    ['nuevo', 'analizando', 'web_analizada', 'email_enviado', 'llamar', 'interesado', 'web_construida', 'web_ensenada'],
  )
  assert.equal(COLUMNAS[2].etiqueta, 'Web analizada')
})

test('26 transiciones, igual que transicion_permitida en SQL', () => {
  let n = 0
  for (const de of ETAPAS) for (const a of ETAPAS) if (transicionPermitida(de, a)) n++
  assert.equal(n, 26)
})

test('movimientos de la especificación', () => {
  assert.ok(transicionPermitida('nuevo', 'analizando'))
  assert.ok(transicionPermitida('analizando', 'nuevo'))
  assert.ok(transicionPermitida('email_enviado', 'llamar'))
  assert.ok(transicionPermitida('llamar', 'interesado'))
  assert.ok(transicionPermitida('web_ensenada', 'cliente'))
  assert.ok(!transicionPermitida('nuevo', 'web_analizada'))
  assert.ok(!transicionPermitida('llamar', 'email_enviado'))
  assert.ok(!transicionPermitida('nuevo', 'cliente'))
  assert.ok(!transicionPermitida('nuevo', 'nuevo'))
})

test('cierres definitivos desde cualquier abierta; un cerrado no se mueve nunca', () => {
  for (const de of COLUMNAS.map((c) => c.etapa)) {
    assert.ok(transicionPermitida(de, 'descartado'), de)
    assert.ok(transicionPermitida(de, 'no_interesado'), de)
  }
  for (const de of ETAPAS_CERRADAS) assert.deepEqual(movimientosDesde(de), [], de)
})

test('botones manuales: los de Claude y sistema no salen; los cierres, al final', () => {
  assert.deepEqual(movimientosManuales('email_enviado'), ['interesado', 'descartado', 'no_interesado'])
  assert.deepEqual(movimientosManuales('nuevo'), ['descartado', 'no_interesado'])
  assert.deepEqual(movimientosManuales('web_ensenada'), ['cliente', 'descartado', 'no_interesado'])
  assert.deepEqual(movimientosManuales('interesado'), ['descartado', 'no_interesado'])
  assert.deepEqual(movimientosManuales('web_construida'), ['web_ensenada', 'descartado', 'no_interesado'])
  assert.ok(!esEtapaManual('email_enviado') && !esEtapaManual('llamar') && !esEtapaManual('analizando'))
})

test('comando para Claude Code', () => {
  assert.equal(comandoAnalizar('ChIJ_abc-123'), '/analizar-web ChIJ_abc-123')
  assert.throws(() => comandoAnalizar('a; rm -rf /'))
  assert.throws(() => comandoAnalizar(''))
})

test('días laborables: solo los terminados, como en SQL', () => {
  // 4/12/2026 es viernes.
  assert.equal(diasLaborablesEntre('2026-12-04', '2026-12-05'), 0)
  assert.equal(diasLaborablesEntre('2026-12-04', '2026-12-07'), 0) // el lunes aún no ha terminado
  assert.equal(diasLaborablesEntre('2026-12-04', '2026-12-08'), 1)
  assert.equal(diasLaborablesEntre('2026-12-04', '2026-12-09'), 2)
  assert.equal(diasLaborablesEntre('2026-12-07', '2026-12-09'), 1) // lunes → miércoles: solo martes
  assert.equal(diasLaborablesEntre('2026-12-05', '2026-12-08'), 1)
  assert.equal(diasLaborablesEntre('2026-12-08', '2026-12-08'), 0)
  assert.equal(diasLaborablesEntre('mal', '2026-12-08'), 0)
  assert.equal(diaLlamar('2026-12-04'), '2026-12-09') // viernes → miércoles (lunes y martes enteros)
  assert.equal(diaLlamar('2026-12-05'), '2026-12-09') // sábado → miércoles
  assert.equal(diaLlamar('2026-12-07'), '2026-12-10') // lunes → jueves
  assert.equal(diaLlamar('2026-12-31'), '2027-01-05') // cambio de año, sin festivos
  // diaLlamar y diasLaborablesEntre cuentan lo mismo
  for (const enviado of ['2026-12-04', '2026-12-05', '2026-12-07', '2026-12-31']) {
    const dia = diaLlamar(enviado)
    assert.equal(diasLaborablesEntre(enviado, dia), 2)
    const antes = new Date(Date.parse(`${dia}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    assert.ok(diasLaborablesEntre(enviado, antes) < 2)
  }
})

test('el día cuenta en hora de Madrid', () => {
  // 23:30 del viernes en Madrid es 22:30 UTC: sigue siendo viernes.
  assert.equal(diaMadrid('2026-12-04T22:30:00Z'), '2026-12-04')
  assert.equal(diaMadrid('2026-12-04T23:30:00Z'), '2026-12-05')
})

test('actores válidos', () => {
  assert.ok(actorValido('ysst'))
  assert.ok(actorValido('sistema'))
  assert.ok(actorValido('claude:sesion_01.a'))
  assert.ok(!actorValido('claude:'))
  assert.ok(!actorValido('pepe'))
  assert.ok(!actorValido('claude:a b'))
})

test('errores de la base → HTTP', () => {
  assert.deepEqual(traducirErrorTicket({ code: 'TK001', message: 'Recarga' }), {
    status: 409,
    tipo: 'conflicto_version',
    error: 'Recarga',
  })
  assert.equal(traducirErrorTicket({ code: 'TK002', message: 'x' })?.status, 422)
  assert.equal(traducirErrorTicket({ code: 'TK003', message: 'x' })?.status, 422)
  assert.equal(traducirErrorTicket({ code: '23505' })?.error, 'Este lead ya tiene un ticket abierto.')
  assert.equal(traducirErrorTicket({ code: '42P01', message: 'x' }), null)
  assert.equal(traducirErrorTicket(new Error('x')), null)
})

// ───────── Arrastrar en el tablero (0003, mover_ticket_libre) ─────────

test('arrastre: desde una abierta, a cualquier otra etapa; un cerrado no se mueve', () => {
  for (const de of COLUMNAS.map((c) => c.etapa)) {
    const d = destinosLibres(de)
    assert.equal(d.length, ETAPAS.length - 1)
    assert.ok(!d.includes(de))
    for (const c of CIERRES_TABLERO) assert.ok(d.includes(c))
  }
  for (const de of ETAPAS_CERRADAS) assert.deepEqual(destinosLibres(de), [])
  assert.ok(destinosLibres('analizando').includes('web_construida'))
})

test('arrastre: los tres cierres piden confirmación', () => {
  assert.deepEqual([...CIERRES_TABLERO], ['cliente', 'no_interesado', 'descartado'])
  assert.ok(esCierreTablero('descartado'))
  assert.ok(!esCierreTablero('web_ensenada'))
})

test('tareaEncaja: espejo de public.tarea_encaja', () => {
  assert.ok(tareaEncaja('analizar', 'nuevo'))
  assert.ok(tareaEncaja('analizar', 'analizando'))
  assert.ok(!tareaEncaja('analizar', 'web_analizada'))
  for (const e of ['interesado', 'web_construida', 'web_ensenada'] as const) {
    assert.ok(tareaEncaja('informe_completo', e))
    assert.ok(tareaEncaja('construir', e))
  }
  assert.ok(!tareaEncaja('informe_completo', 'email_enviado'))
  assert.ok(!tareaEncaja('construir', 'llamar'))
})

// ───────────────────────── Email editado por Ysst ─────────────────────────

test('partesEmail y componerEmailMd: ida y vuelta con el formato de la skill', () => {
  const md = componerEmailMd('  Tu web en el móvil ', 'Hola, Juan:\n\nUna idea.\n')
  assert.equal(md, '**Asunto:** Tu web en el móvil\n\nHola, Juan:\n\nUna idea.\n')
  assert.deepEqual(partesEmail({ contenidoMd: md, datos: null }), { asunto: 'Tu web en el móvil', cuerpo: 'Hola, Juan:\n\nUna idea.' })
  // `datos.asunto` manda sobre la línea del Markdown.
  assert.equal(partesEmail({ contenidoMd: md, datos: { asunto: 'Otro' } }).asunto, 'Otro')
})

test('validarEdicionEmail: limpia, rechaza vacíos, sin cambios y asunto en varias líneas', () => {
  const anterior = { asunto: 'Hola', cuerpo: 'Texto' }
  const ok = validarEdicionEmail({ asunto: ' Hola ', cuerpo: 'Texto nuevo\r\n', nota: '  ', base: 2 }, anterior)
  assert.deepEqual(ok, { ok: true, edicion: { asunto: 'Hola', cuerpo: 'Texto nuevo', nota: null, base: 2 } })
  const conNota = validarEdicionEmail({ asunto: 'Hola', cuerpo: 'Otro', nota: 'Más cercano', base: 1 }, anterior)
  assert.equal(conNota.ok && conNota.edicion.nota, 'Más cercano')
  assert.equal(validarEdicionEmail({ asunto: 'Hola', cuerpo: ' Texto ', base: 1 }, anterior).ok, false)
  assert.equal(validarEdicionEmail({ asunto: '', cuerpo: 'x', base: 1 }, anterior).ok, false)
  assert.equal(validarEdicionEmail({ asunto: 'a\nb', cuerpo: 'x', base: 1 }, anterior).ok, false)
  assert.equal(validarEdicionEmail({ asunto: 'a', cuerpo: 'x', base: 0 }, anterior).ok, false)
  assert.equal(validarEdicionEmail({ asunto: 'a', cuerpo: 'x'.repeat(5001), base: 1 }, null).ok, false)
})

test('email de contacto escrito a mano: minúsculas, vacío = sin email, basura rechazada', () => {
  assert.deepEqual(normalizarEmailContacto('  Hola@VHelaluminio.com '), { email: 'hola@vhelaluminio.com' })
  assert.deepEqual(normalizarEmailContacto('   '), { email: null })
  assert.equal(normalizarEmailContacto('no es un email'), null)
  assert.equal(normalizarEmailContacto('a@b'), null)
  assert.equal(normalizarEmailContacto(42), null)
  assert.equal(normalizarEmailContacto(`${'a'.repeat(250)}@b.es`), null)
})

test('enviar desde la app: exige la línea de baja, la reconoce con o sin tilde', () => {
  assert.equal(tieneLineaDeBaja('Hola\n\nSi no te interesa, contesta «no» y no volveré a escribirte.'), true)
  assert.equal(tieneLineaDeBaja('Si no te interesa, contéstame «NO» y no te vuelvo a escribir'), true)
  assert.equal(tieneLineaDeBaja('Si no te interesa, contestame "no".'), true)
  assert.equal(tieneLineaDeBaja('Un saludo,\nAndrei'), false)
  assert.equal(tieneLineaDeBaja('Contesta noviembre'), false)
})

test('enviar desde la app: el texto sale tal cual, sin corregir, con el pie de datos', () => {
  const cuerpo = 'Te viene bien el algún día por la tarde?\r\n\r\n—\r\nAndrei'
  assert.equal(
    textoParaEnviar(cuerpo),
    `Te viene bien el algún día por la tarde?\n\n—\nAndrei\n\n\n${PIE_PROTECCION_DATOS}\n`,
  )
})

test('enviar desde la app: el pie de datos no se repite si ya está', () => {
  const conPie = textoParaEnviar('Hola')
  assert.equal(textoParaEnviar(conPie), conPie)
  assert.equal(conPie.match(/LOPDGDD/g)?.length, 1)
})

test('pie de datos: identidad, fuente y base legal', () => {
  for (const trozo of ['Andrei Leads', 'andreileads.com/privacidad', 'andrei@andreileads.com', 'ficha de Google', 'art. 19 LOPDGDD', 'No se cede', 'Sus derechos: responda a este email'])
    assert.ok(PIE_PROTECCION_DATOS.includes(trozo), trozo)
})
