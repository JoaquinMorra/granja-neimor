import { createClient } from '@/lib/supabase/server'
import { calcularAgregadosCierre } from '@/lib/cierres/calcular-agregados'
import { getPeriodoActual } from '@/lib/utils'
import NuevoCierreClient from './NuevoCierreClient'
import type { CierreMensual } from '@/types'

export default async function NuevoCierrePage() {
  const supabase = await createClient()

  // Solo cuentan los cierres vigentes: uno anulado libera su anio/mes para
  // poder volver a cerrarlo (ver 016_cierre_mensual_un_boton.sql). Se pide
  // antes que todo lo demás porque también sirve de ancla para calcular el
  // período sugerido (ver lib/periodo-contable.ts).
  const [{ data: existentes }, { data: anteriorRaw }] = await Promise.all([
    supabase.from('cierres_mensuales').select('anio, mes').is('anulado_en', null),
    supabase.from('cierres_mensuales').select('*').is('anulado_en', null).order('fecha_fin', { ascending: false }).limit(1).maybeSingle(),
  ])

  const anclaUltimoCierre = (anteriorRaw as CierreMensual | null)?.fecha_fin ?? null
  const periodo = getPeriodoActual(anclaUltimoCierre)

  const inicioDate = new Date(periodo.inicio + 'T12:00:00')
  const anioDefault = inicioDate.getFullYear()
  const mesDefault = inicioDate.getMonth() + 1

  const agregadosIniciales = await calcularAgregadosCierre(supabase, periodo.inicio, periodo.fin)

  return (
    <NuevoCierreClient
      fechaInicioDefault={periodo.inicio}
      fechaFinDefault={periodo.fin}
      anioDefault={anioDefault}
      mesDefault={mesDefault}
      agregadosIniciales={agregadosIniciales}
      cierresExistentes={existentes ?? []}
      cierreAnterior={(anteriorRaw as CierreMensual) ?? null}
    />
  )
}
