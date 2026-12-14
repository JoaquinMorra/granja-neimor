import { createClient } from '@/lib/supabase/server'
import { getSemanaActual, getSemanaQueContiene, getSemanaSiguiente } from '@/lib/semanal/rango'
import { getDatosMercadoSemana } from '@/lib/mercado/semanal-datos'
import { hoyISO } from '@/lib/utils'
import MercadoSemanalClient from './MercadoSemanalClient'

export default async function MercadoSemanalPage({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string }>
}) {
  const { inicio } = await searchParams
  const semanaActual = getSemanaActual()
  const semana = inicio ? getSemanaQueContiene(inicio) : semanaActual

  const supabase = await createClient()
  const datos = await getDatosMercadoSemana(supabase, semana)

  const esSemanaActual = semana.inicio === semanaActual.inicio
  const haySemanaSiguiente = !esSemanaActual

  return (
    <MercadoSemanalClient
      datos={datos}
      hoy={hoyISO()}
      esSemanaActual={esSemanaActual}
      haySemanaSiguiente={haySemanaSiguiente}
      semanaSiguienteInicio={haySemanaSiguiente ? getSemanaSiguiente(semana).inicio : null}
    />
  )
}
