import { createClient } from '@/lib/supabase/server'
import CierresClient from './CierresClient'
import { calcularAgregadosCierre } from '@/lib/cierres/calcular-agregados'
import { getPeriodoAnterior, periodoQueContiene, sumarDias, hoyISO } from '@/lib/utils'
import type { CierreMensual } from '@/types'

export default async function CierresPage() {
  const supabase = await createClient()
  const { data: cierresRaw } = await supabase
    .from('cierres_mensuales')
    .select('id, anio, mes, fecha_inicio, fecha_fin, fecha_cierre, total_ventas, total_egresos_caja, ganancia_neta, pdf_path, anulado_en')
    .order('fecha_fin', { ascending: false })

  type CierreFila = Pick<
    CierreMensual,
    'id' | 'anio' | 'mes' | 'fecha_inicio' | 'fecha_fin' | 'fecha_cierre' | 'total_ventas' | 'total_egresos_caja' | 'ganancia_neta' | 'pdf_path' | 'anulado_en'
  >
  const cierres = (cierresRaw ?? []) as CierreFila[]
  const ultimoVigente = cierres.find((c) => !c.anulado_en) ?? null

  // El próximo período a cerrar arranca el día siguiente al fin del último
  // cierre vigente (encadenado, sin huecos ni superposiciones). Si todavía
  // no se cerró nunca un mes, se sugiere el último período ya terminado
  // (no tiene sentido ofrecer retroceder años de historial sin cerrar).
  const proximoPeriodo = ultimoVigente
    ? periodoQueContiene(sumarDias(ultimoVigente.fecha_fin, 1))
    : getPeriodoAnterior()

  const inicioDate = new Date(proximoPeriodo.inicio + 'T12:00:00')
  const anio = inicioDate.getFullYear()
  const mes = inicioDate.getMonth() + 1

  const agregados = await calcularAgregadosCierre(supabase, proximoPeriodo.inicio, proximoPeriodo.fin)

  const yaExisteProximo = cierres.some((c) => !c.anulado_en && c.anio === anio && c.mes === mes)
  const hoy = hoyISO()

  return (
    <CierresClient
      cierres={cierres}
      proximoPeriodo={{ ...proximoPeriodo, anio, mes }}
      resumenProximo={{
        totalVentas: agregados.totalVentas,
        totalEgresosCaja: agregados.totalEgresosCaja,
        gananciaNeta: agregados.gananciaNeta,
        totalHuevos: agregados.totalHuevos,
        hayFechasFuturas: agregados.hayFechasFuturas,
      }}
      periodoAunNoTermino={hoy < proximoPeriodo.fin}
      yaExisteProximo={yaExisteProximo}
    />
  )
}
