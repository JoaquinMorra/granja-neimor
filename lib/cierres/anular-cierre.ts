'use server'

import { createClient } from '@/lib/supabase/server'

export type AnularCierreResult = { ok: true } | { error: string }

export async function anularCierreMensual(cierreId: string, motivo: string): Promise<AnularCierreResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { error } = await supabase.rpc('anular_cierre_mensual', {
    p_cierre_id: cierreId,
    p_anulado_por: user?.id ?? null,
    p_motivo: motivo || null,
  })

  if (error) return { error: error.message }
  return { ok: true }
}
