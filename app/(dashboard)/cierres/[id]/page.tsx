import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { obtenerDetalleCierre, obtenerCierreAnterior } from '@/lib/cierres/obtener-detalle-cierre'
import DetalleCierreClient from './DetalleCierreClient'

export default async function DetalleCierrePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  const detalle = await obtenerDetalleCierre(supabase, id)
  if (!detalle) notFound()

  const [anteriorRaw, { data: posteriores }] = await Promise.all([
    obtenerCierreAnterior(supabase, detalle.cierre.fecha_inicio),
    supabase
      .from('cierres_mensuales')
      .select('id')
      .is('anulado_en', null)
      .gt('fecha_fin', detalle.cierre.fecha_fin),
  ])

  // Solo se puede anular el cierre vigente más reciente, para no dejar
  // huecos sueltos en el medio de la historia.
  const esElMasReciente = !detalle.cierre.anulado_en && (posteriores ?? []).length === 0

  return (
    <DetalleCierreClient
      cierre={detalle.cierre}
      ventas={detalle.ventas}
      egresosCaja={detalle.egresosCaja}
      comprasProveedor={detalle.comprasProveedor}
      produccion={detalle.produccion}
      cierreAnterior={anteriorRaw}
      esElMasReciente={esElMasReciente}
    />
  )
}
