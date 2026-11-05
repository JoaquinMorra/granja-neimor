import { createClient } from '@/lib/supabase/server'
import CajaClient from './CajaClient'
import { getPeriodoActual, getUltimosPeriodos, hoyISO, sumarDias } from '@/lib/utils'
import { obtenerAnclaUltimoCierre } from '@/lib/periodo-contable'
import type { CajaConSaldoAcumulado, CierreSemanal, SaldosCaja } from '@/types'

export default async function CajaPage({
  searchParams,
}: {
  searchParams: Promise<{
    periodo?: string
    inicio?: string
    fin?: string
    tipo?: string
    categorias?: string
    medios?: string
    q?: string
  }>
}) {
  const supabase = await createClient()
  const {
    periodo: periodoParam,
    inicio: inicioParam,
    fin: finParam,
    tipo: tipoParam,
    categorias: categoriasParam,
    medios: mediosParam,
    q: qParam,
  } = await searchParams
  const anclaUltimoCierre = await obtenerAnclaUltimoCierre(supabase)
  const periodos = getUltimosPeriodos(6, anclaUltimoCierre)
  const periodoActual = getPeriodoActual(anclaUltimoCierre)

  const periodoEncontrado = periodoParam
    ? periodos.find((p) => p.inicio === periodoParam)
    : undefined

  // Rango personalizado (ej. un mes que se cerró antes/después del día 5
  // habitual, o uno de los botones rápidos de fecha): tiene prioridad sobre
  // el período fijo si viene en la URL.
  const esPersonalizado = !!(inicioParam && finParam)
  const mesInicio = esPersonalizado ? inicioParam! : periodoEncontrado?.inicio ?? periodoActual.inicio
  const mesFin = esPersonalizado ? finParam! : periodoEncontrado?.fin ?? periodoActual.fin

  const fmt: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
  const periodoLabel = `${new Date(mesInicio + 'T12:00:00').toLocaleDateString('es-AR', fmt)} – ${new Date(mesFin + 'T12:00:00').toLocaleDateString('es-AR', fmt)}`

  const inicioHistorico = periodos[0].inicio
  const hoy = hoyISO()

  // Filtros avanzados del listado (no afectan los KPIs de arriba, que
  // siempre muestran el total real del período elegido).
  const tipo = tipoParam && tipoParam !== 'todos' ? tipoParam : null
  const categoriasFiltro = categoriasParam ? categoriasParam.split(',').filter(Boolean) : []
  const mediosFiltro = mediosParam ? mediosParam.split(',').filter(Boolean) : []
  const qFiltro = qParam?.trim() ? qParam.trim().replace(/[,()]/g, ' ') : ''

  let queryTabla = supabase
    .from('vista_caja_running')
    .select('*')
    .gte('fecha', mesInicio)
    .lte('fecha', mesFin)

  if (tipo) queryTabla = queryTabla.eq('tipo', tipo)
  if (categoriasFiltro.length > 0) queryTabla = queryTabla.in('categoria', categoriasFiltro)
  if (mediosFiltro.length > 0) queryTabla = queryTabla.in('medio_pago', mediosFiltro)
  if (qFiltro) queryTabla = queryTabla.or(`categoria.ilike.%${qFiltro}%,descripcion.ilike.%${qFiltro}%`)

  queryTabla = queryTabla.order('fecha', { ascending: false }).order('created_at', { ascending: false })

  const [
    { data: movimientos },
    { data: movimientosTabla },
    { data: resumenMensual },
    { data: futuras },
    { data: ultimoCierreRaw },
    { data: saldosCajaRaw },
  ] = await Promise.all([
    // Para los KPIs/gráficos del período se excluyen los movimientos de
    // "Ajuste de cierre" (los genera crear_cierre_semanal cuando hay
    // diferencia entre lo contado y lo que decía el sistema): son
    // correcciones puntuales de arrastre histórico, no flujo de caja
    // operativo normal del mes — contarlos ahí infla ingresos/egresos de
    // forma engañosa. Sí siguen apareciendo en el listado de movimientos
    // (tabla de abajo) y en el saldo real acumulado, que es donde
    // corresponde que se vean.
    supabase
      .from('caja')
      .select('*')
      .gte('fecha', mesInicio)
      .lte('fecha', mesFin)
      .neq('categoria', 'Ajuste de cierre')
      .order('fecha', { ascending: false })
      .order('created_at', { ascending: false }),
    queryTabla,
    supabase
      .from('caja')
      .select('fecha, tipo, monto')
      .gte('fecha', inicioHistorico)
      .neq('categoria', 'Ajuste de cierre')
      .order('fecha'),
    supabase
      .from('caja')
      .select('id')
      .gt('fecha', hoy),
    supabase
      .from('cierres_semanales')
      .select('*')
      .is('anulado_en', null)
      .order('fecha_hasta', { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Saldo real total (toda la historia, no el período elegido) — distinto
    // de "Saldo del período" de arriba a propósito: uno es el flujo de este
    // mes, el otro es cuánta plata hay realmente ahora.
    supabase.from('vista_saldos_caja').select('*').maybeSingle(),
  ])

  const ultimoCierre = (ultimoCierreRaw as CierreSemanal | null) ?? null
  const saldosCaja = (saldosCajaRaw as SaldosCaja | null) ?? { saldo_efectivo: 0, saldo_banco: 0, saldo_total: 0 }

  // Botón rápido "Desde el último cierre": si nunca se hizo un cierre, no
  // tiene sentido mostrarlo (no hay desde cuándo contar).
  const rangoDesdeUltimoCierre = ultimoCierre
    ? { inicio: sumarDias(ultimoCierre.fecha_hasta, 1), fin: hoy }
    : null

  return (
    <CajaClient
      movimientos={movimientos ?? []}
      movimientosTabla={(movimientosTabla ?? []) as CajaConSaldoAcumulado[]}
      resumenMensual={resumenMensual ?? []}
      periodoLabel={periodoLabel}
      periodoInicio={mesInicio}
      periodoFin={mesFin}
      periodos={periodos}
      cantFuturas={futuras?.length ?? 0}
      esPersonalizado={esPersonalizado}
      rangoDesdeUltimoCierre={rangoDesdeUltimoCierre}
      ultimoCierreFechaCierre={ultimoCierre?.fecha_cierre ?? null}
      saldosCaja={saldosCaja}
      filtros={{
        tipo: tipoParam ?? 'todos',
        categorias: categoriasFiltro,
        medios: mediosFiltro,
        q: qParam ?? '',
      }}
    />
  )
}
