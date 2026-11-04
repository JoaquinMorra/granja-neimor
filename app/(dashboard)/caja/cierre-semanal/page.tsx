import { createClient } from '@/lib/supabase/server'
import CierreSemanalClient from './CierreSemanalClient'
import { hoyISO, sumarDias } from '@/lib/utils'
import type { CierreSemanal } from '@/types'

export default async function CierreSemanalPage() {
  const supabase = await createClient()

  const { data: cierresRaw } = await supabase.from('cierres_semanales').select('*').order('fecha_hasta', { ascending: false })

  const cierres = (cierresRaw ?? []) as CierreSemanal[]
  const ultimoVigente = cierres.find((c) => !c.anulado_en) ?? null

  // Igual que en el dashboard: por fecha posterior al último cierre
  // vigente, no por cierre_semanal_id IS NULL (ese backlog histórico
  // anterior a esta función nunca se etiqueta y no debe contar como
  // "pendiente").
  const { count: movimientosPendientes } = ultimoVigente
    ? await supabase.from('caja').select('id', { count: 'exact', head: true }).gt('fecha', ultimoVigente.fecha_hasta)
    : await supabase.from('caja').select('id', { count: 'exact', head: true })

  // Rango sugerido para el próximo cierre: del día siguiente al último
  // cierre vigente (o desde siempre, si nunca se hizo uno) hasta hoy.
  const sugerenciaDesde = ultimoVigente ? sumarDias(ultimoVigente.fecha_hasta, 1) : null

  return (
    <CierreSemanalClient
      cierres={cierres}
      ultimoVigenteId={ultimoVigente?.id ?? null}
      sugerenciaDesde={sugerenciaDesde}
      hoy={hoyISO()}
      movimientosPendientes={movimientosPendientes ?? 0}
    />
  )
}
