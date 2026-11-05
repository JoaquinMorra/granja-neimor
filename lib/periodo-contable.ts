import type { createClient } from '@/lib/supabase/server'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

// Última fecha_fin de un Cierre de Mes real (no anulado), si existe. Se usa
// como ancla para getPeriodoActual/getPeriodoAnterior/getUltimosPeriodos/
// getPeriodoInfo (lib/utils.ts): apenas se cierra un período con el botón
// de /cierres, toda la app (Caja, Ventas, Dashboard, Mercado, Costos,
// reporte de Producción) tiene que enterarse de cuál es el período actual
// real sin que haga falta ir a tocar la lista EXCEPCIONES_PERIODO a mano.
export async function obtenerAnclaUltimoCierre(supabase: SupabaseServerClient): Promise<string | null> {
  const { data } = await supabase
    .from('cierres_mensuales')
    .select('fecha_fin')
    .is('anulado_en', null)
    .order('fecha_fin', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data?.fecha_fin ?? null
}
