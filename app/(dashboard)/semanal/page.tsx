import { createClient } from '@/lib/supabase/server'
import { getSemanaActual, getSemanaQueContiene, getSemanaSiguiente } from '@/lib/semanal/rango'
import { getDatosSemana } from '@/lib/semanal/datos'
import { hoyISO } from '@/lib/utils'
import SemanalClient from './SemanalClient'

export default async function SemanalPage({
  searchParams,
}: {
  searchParams: Promise<{ inicio?: string }>
}) {
  const { inicio } = await searchParams
  // getSemanaQueContiene normaliza cualquier fecha al sábado que le
  // corresponde, así que un ?inicio= que no caiga justo en sábado (no
  // debería pasar navegando desde la UI, pero por las dudas) no rompe nada.
  const semanaActual = getSemanaActual()
  const semana = inicio ? getSemanaQueContiene(inicio) : semanaActual

  const supabase = await createClient()
  const datos = await getDatosSemana(supabase, semana)

  const esSemanaActual = semana.inicio === semanaActual.inicio
  // No tiene sentido ofrecer "siguiente" más allá de la semana en curso.
  const haySemanaSiguiente = !esSemanaActual

  return (
    <SemanalClient
      datos={datos}
      hoy={hoyISO()}
      esSemanaActual={esSemanaActual}
      haySemanaSiguiente={haySemanaSiguiente}
      semanaSiguienteInicio={haySemanaSiguiente ? getSemanaSiguiente(semana).inicio : null}
    />
  )
}
