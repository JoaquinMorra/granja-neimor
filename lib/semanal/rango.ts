import { hoyISO, sumarDias, nombreMes } from '@/lib/utils'

// La semana de control va de SÁBADO a VIERNES, y NO se corta por fin de
// mes — es independiente del período contable (6 al 5) que usa el resto
// del sistema (Caja, Ventas, Cierres). Esto es a propósito: reemplaza el
// control semanal en papel, que siempre fue sábado-a-viernes.
export type SemanaRange = { inicio: string; fin: string }
export type SemanaRangeConLabel = SemanaRange & { label: string }

function labelSemana(inicio: string, fin: string): string {
  const [anioIni, mesIni, diaIni] = inicio.split('-').map(Number)
  const [anioFin, mesFin, diaFin] = fin.split('-').map(Number)
  const nombreMesIni = nombreMes(mesIni).toLowerCase()
  const nombreMesFin = nombreMes(mesFin).toLowerCase()

  if (mesIni === mesFin && anioIni === anioFin) {
    return `Semana del ${diaIni} al ${diaFin} de ${nombreMesFin}`
  }
  if (anioIni === anioFin) {
    return `Semana del ${diaIni} de ${nombreMesIni} al ${diaFin} de ${nombreMesFin}`
  }
  return `Semana del ${diaIni} de ${nombreMesIni} de ${anioIni} al ${diaFin} de ${nombreMesFin} de ${anioFin}`
}

// Sábado anterior o igual a la fecha dada (JS: 0=domingo...6=sábado).
export function getSemanaQueContiene(fechaISO: string): SemanaRangeConLabel {
  const fecha = new Date(fechaISO + 'T12:00:00')
  const diaSemana = fecha.getDay()
  const offsetHastaSabado = (diaSemana - 6 + 7) % 7
  const inicio = sumarDias(fechaISO, -offsetHastaSabado)
  const fin = sumarDias(inicio, 6)
  return { inicio, fin, label: labelSemana(inicio, fin) }
}

export function getSemanaActual(): SemanaRangeConLabel {
  return getSemanaQueContiene(hoyISO())
}

export function getSemanaAnterior(semana: SemanaRange): SemanaRangeConLabel {
  return getSemanaQueContiene(sumarDias(semana.inicio, -7))
}

export function getSemanaSiguiente(semana: SemanaRange): SemanaRangeConLabel {
  return getSemanaQueContiene(sumarDias(semana.inicio, 7))
}

// Últimas `n` semanas terminando (incluida) en `semana`, ordenadas de más
// vieja a más nueva — pensada para el gráfico de evolución y el promedio
// de 4 semanas, ambos anclados a la semana que se esté mirando (no
// necesariamente la de hoy).
export function getUltimasSemanas(n: number, semana: SemanaRangeConLabel): SemanaRangeConLabel[] {
  const semanas: SemanaRangeConLabel[] = []
  let actual = semana
  for (let i = 0; i < n; i++) {
    semanas.unshift(actual)
    actual = getSemanaAnterior(actual)
  }
  return semanas
}
