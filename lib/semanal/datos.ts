import type { createClient } from '@/lib/supabase/server'
import { huevosACajones, hoyISO } from '@/lib/utils'
import { getUltimasSemanas, getSemanaAnterior, type SemanaRange, type SemanaRangeConLabel } from './rango'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

export type VentaFila = {
  id: string
  fecha: string
  cliente: string
  tipo_venta: string
  producto: string | null
  cantidad: number
  equivalente_huevos: number
  monto: number
  monto_cobrado: number
  monto_debe: number
  metodo_pago: string | null
  estado: string
}

export type CajaFila = {
  id: string
  fecha: string
  tipo: 'INGRESO' | 'EGRESO'
  categoria: string
  descripcion: string | null
  medio_pago: string
  monto: number
}

export type CobroDeudaViejaFila = {
  fecha_pago: string
  cliente: string
  monto: number
  metodo: string
  venta_fecha: string
}

export type ClienteDeuda = { cliente: string; saldo: number }

export type ProduccionDiaFila = { fecha: string; porGalpon: Record<string, number>; total: number }

type Semaforo = 'verde' | 'amarillo' | 'rojo' | 'gris'
export type Variacion = { vsSemanaAnterior: number | null; vsPromedio4Semanas: number | null; semaforo: Semaforo }

function sumBy<T>(items: T[], key: (item: T) => string, value: (item: T) => number): { key: string; monto: number }[] {
  const acc = new Map<string, number>()
  for (const item of items) {
    const k = key(item)
    acc.set(k, (acc.get(k) ?? 0) + value(item))
  }
  return Array.from(acc.entries()).map(([k, monto]) => ({ key: k, monto })).sort((a, b) => b.monto - a.monto)
}

function enRango(fecha: string, rango: SemanaRange): boolean {
  return fecha >= rango.inicio && fecha <= rango.fin
}

// invertido=true para métricas donde "menos es mejor" (egresos, deudas nuevas).
function calcularVariacion(actual: number, anterior: number | null, promedio: number | null, invertido = false): Variacion {
  const pct = (base: number | null) => (base === null || base === 0 ? null : actual / base - 1)
  const vsSemanaAnterior = pct(anterior)
  const vsPromedio4Semanas = pct(promedio)

  let semaforo: Semaforo = 'gris'
  if (vsPromedio4Semanas !== null) {
    const favorable = invertido ? -vsPromedio4Semanas : vsPromedio4Semanas
    semaforo = favorable > 0.05 ? 'verde' : favorable < -0.05 ? 'rojo' : 'amarillo'
  }
  return { vsSemanaAnterior, vsPromedio4Semanas, semaforo }
}

type SemanaResumen = {
  semana: SemanaRangeConLabel
  cajonesVendidos: number
  facturado: number
  cobradoCaja: number
  egresos: number
  produccionTotal: number
}

export type DatosSemana = {
  semana: SemanaRangeConLabel

  cajonesVendidos: number
  cajonesVendidosVariacion: Variacion
  cajonesPorProducto: { producto: string; cantidad: number }[]

  facturado: number
  facturadoVariacion: Variacion

  cobradoCaja: number
  cobradoCajaVariacion: Variacion
  cobradoCajaEfectivo: number
  cobradoCajaTransferencia: number

  flujoNeto: number
  flujoNetoVariacion: Variacion

  egresos: number
  egresosVariacion: Variacion
  egresosPorCategoria: { categoria: string; monto: number }[]

  deudasNuevas: number
  deudasNuevasVariacion: Variacion
  deudasNuevasPctSobreFacturado: number | null

  deudaTotalActual: number
  deudaTotalVariacion: number | null // vs cierre de semana anterior, en %

  produccionTotal: number
  produccionTotalVariacion: Variacion

  // Detalle para las secciones expandibles
  ventas: VentaFila[]
  cobros: CajaFila[]
  egresosList: CajaFila[]
  deudasNuevasList: VentaFila[]
  cobrosDeDeudaVieja: CobroDeudaViejaFila[]
  topDeudores: ClienteDeuda[]
  produccionDiaria: ProduccionDiaFila[]
  galpones: { id: string; nombre: string }[]

  // Para el gráfico de evolución (12 semanas, terminando en la seleccionada)
  evolucion: { label: string; inicio: string; cajones: number; facturado: number }[]
}

const CATEGORIA_AJUSTE_CIERRE = 'Ajuste de cierre'

function nombreProducto(p: any): string | null {
  if (!p) return null
  return Array.isArray(p) ? p[0]?.nombre ?? null : p.nombre ?? null
}

function unoOProdLista(r: any): any {
  return Array.isArray(r) ? r[0] : r
}

export async function getDatosSemana(supabase: SupabaseServerClient, semanaSeleccionada: SemanaRangeConLabel): Promise<DatosSemana> {
  const semanas12 = getUltimasSemanas(12, semanaSeleccionada)
  const semanaAnterior = getSemanaAnterior(semanaSeleccionada)
  const rangoInicio = semanas12[0].inicio
  const rangoFin = semanaSeleccionada.fin
  const hoy = hoyISO()

  const [
    { data: ventasRaw },
    { data: cajaRaw },
    { data: produccionRaw },
    { data: galponesRaw },
    { data: topDeudoresRaw },
    { data: deudaActualRaw },
    { data: deudaAnteriorRaw },
  ] = await Promise.all([
    supabase
      .from('ventas')
      .select('id, fecha, cliente, tipo_venta, cantidad, equivalente_huevos, estado, metodo_pago, monto_cobrado, monto_debe, producto:productos(nombre)')
      .gte('fecha', rangoInicio)
      .lte('fecha', rangoFin)
      .order('fecha', { ascending: false }),
    supabase
      .from('caja')
      .select('id, fecha, tipo, categoria, descripcion, monto, medio_pago')
      .gte('fecha', rangoInicio)
      .lte('fecha', rangoFin)
      .neq('categoria', CATEGORIA_AJUSTE_CIERRE)
      .order('fecha', { ascending: false }),
    supabase
      .from('produccion_diaria')
      .select('fecha, huevos, muertes, lote:lotes(galpon_id)')
      .gte('fecha', rangoInicio)
      .lte('fecha', rangoFin)
      .is('deleted_at', null),
    supabase.from('galpones').select('id, nombre, orden').order('orden'),
    supabase.from('vista_saldos_clientes').select('cliente, saldo').order('saldo', { ascending: false }).limit(10),
    supabase.rpc('deuda_total_a_fecha', { p_fecha: semanaSeleccionada.fin > hoy ? hoy : semanaSeleccionada.fin }),
    supabase.rpc('deuda_total_a_fecha', { p_fecha: semanaAnterior.fin > hoy ? hoy : semanaAnterior.fin }),
  ])

  const ventas: VentaFila[] = (ventasRaw ?? []).map((v: any) => ({
    id: v.id,
    fecha: v.fecha,
    cliente: v.cliente,
    tipo_venta: v.tipo_venta,
    producto: nombreProducto(v.producto),
    cantidad: v.cantidad,
    equivalente_huevos: v.equivalente_huevos,
    monto: (v.monto_cobrado ?? 0) + (v.monto_debe ?? 0),
    monto_cobrado: v.monto_cobrado ?? 0,
    monto_debe: v.monto_debe ?? 0,
    metodo_pago: v.metodo_pago,
    estado: v.estado,
  }))

  const caja: CajaFila[] = (cajaRaw ?? []).map((c: any) => ({
    id: c.id,
    fecha: c.fecha,
    tipo: c.tipo,
    categoria: c.categoria,
    descripcion: c.descripcion,
    medio_pago: c.medio_pago,
    monto: c.monto,
  }))

  // ── Bucketear por semana (ventas/caja/producción) para las 12 semanas,
  // y de ahí derivar la semana seleccionada, la anterior, y el promedio de
  // las 4 previas — todo de la misma data ya traída, sin pegarle más a la DB.
  const resumenPorSemana: SemanaResumen[] = semanas12.map((semana) => {
    const ventasSemana = ventas.filter((v) => enRango(v.fecha, semana))
    const cajaSemana = caja.filter((c) => enRango(c.fecha, semana))
    const produccionSemana = (produccionRaw ?? []).filter((p: any) => enRango(p.fecha, semana))

    const cajonesVendidos = huevosACajones(ventasSemana.reduce((s, v) => s + v.equivalente_huevos, 0))
    const facturado = ventasSemana.reduce((s, v) => s + v.monto, 0)
    const cobradoCaja = cajaSemana.filter((c) => c.tipo === 'INGRESO').reduce((s, c) => s + c.monto, 0)
    const egresos = cajaSemana.filter((c) => c.tipo === 'EGRESO').reduce((s, c) => s + c.monto, 0)
    const produccionTotal = produccionSemana.reduce((s: number, p: any) => s + p.huevos, 0)

    return { semana, cajonesVendidos, facturado, cobradoCaja, egresos, produccionTotal }
  })

  const actualResumen = resumenPorSemana[resumenPorSemana.length - 1]
  const anteriorResumen: SemanaResumen | undefined = resumenPorSemana[resumenPorSemana.length - 2]
  const previas4 = resumenPorSemana.slice(Math.max(0, resumenPorSemana.length - 5), resumenPorSemana.length - 1)
  const promedio = (fn: (r: SemanaResumen) => number) =>
    previas4.length > 0 ? previas4.reduce((s, r) => s + fn(r), 0) / previas4.length : null

  const ventasSeleccionada = ventas.filter((v) => enRango(v.fecha, semanaSeleccionada))
  const cajaSeleccionada = caja.filter((c) => enRango(c.fecha, semanaSeleccionada))
  const cobrosSeleccionada = cajaSeleccionada.filter((c) => c.tipo === 'INGRESO')
  const egresosSeleccionada = cajaSeleccionada.filter((c) => c.tipo === 'EGRESO')

  const cobradoCajaEfectivo = cobrosSeleccionada.filter((c) => c.medio_pago === 'EFECTIVO').reduce((s, c) => s + c.monto, 0)
  const cobradoCajaTransferencia = cobrosSeleccionada.filter((c) => c.medio_pago === 'TRANSFERENCIA').reduce((s, c) => s + c.monto, 0)

  const deudasNuevasList = ventasSeleccionada.filter((v) => v.monto_debe > 0)
  const deudasNuevas = deudasNuevasList.reduce((s, v) => s + v.monto_debe, 0)

  const cajonesPorProducto = sumBy(
    ventasSeleccionada,
    (v) => v.producto ?? v.tipo_venta,
    (v) => huevosACajones(v.equivalente_huevos)
  ).map((r) => ({ producto: r.key, cantidad: Math.round(r.monto * 10) / 10 }))

  const egresosPorCategoria = sumBy(egresosSeleccionada, (c) => c.categoria, (c) => c.monto)
    .map((r) => ({ categoria: r.key, monto: r.monto }))

  // ── Producción diaria por galpón (para la tabla 7×N de la sección expandible) ──
  const galpones = (galponesRaw ?? []) as { id: string; nombre: string; orden: number }[]
  const diasSemana: string[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(semanaSeleccionada.inicio + 'T12:00:00')
    d.setDate(d.getDate() + i)
    diasSemana.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  const produccionDiaria: ProduccionDiaFila[] = diasSemana.map((fecha) => {
    const filas = (produccionRaw ?? []).filter((p: any) => p.fecha === fecha)
    const porGalpon: Record<string, number> = {}
    for (const g of galpones) porGalpon[g.id] = 0
    let total = 0
    for (const p of filas as any[]) {
      const lote = unoOProdLista(p.lote)
      const galponId: string | undefined = lote?.galpon_id
      if (galponId && galponId in porGalpon) porGalpon[galponId] += p.huevos
      total += p.huevos
    }
    return { fecha, porGalpon, total }
  })

  // ── Cobros de deuda vieja: pagos de esta semana que corresponden a ventas
  // de ANTES de que empezara esta semana. Se hace en 2 pasos (no embebido
  // en el Promise.all de arriba) porque filtrar por una columna de una
  // tabla referenciada (pago.fecha_pago) con el cliente de Supabase es
  // poco confiable — más simple y seguro traer los pagos de la semana y
  // después cruzar con pagos_ventas/ventas en una segunda consulta.
  const { data: pagosSemanaRaw } = await supabase
    .from('pagos')
    .select('id, fecha_pago, cliente, metodo')
    .gte('fecha_pago', semanaSeleccionada.inicio)
    .lte('fecha_pago', semanaSeleccionada.fin)

  let cobrosDeDeudaVieja: CobroDeudaViejaFila[] = []
  if (pagosSemanaRaw && pagosSemanaRaw.length > 0) {
    const { data: asignacionesRaw } = await supabase
      .from('pagos_ventas')
      .select('pago_id, monto_asignado, venta:ventas(fecha)')
      .in('pago_id', pagosSemanaRaw.map((p) => p.id))

    const pagoPorId = new Map(pagosSemanaRaw.map((p) => [p.id, p]))
    cobrosDeDeudaVieja = (asignacionesRaw ?? [])
      .map((a: any) => ({ a, venta: unoOProdLista(a.venta) }))
      .filter(({ venta }) => venta && venta.fecha < semanaSeleccionada.inicio)
      .map(({ a, venta }) => {
        const pago = pagoPorId.get(a.pago_id)!
        return {
          fecha_pago: pago.fecha_pago,
          cliente: pago.cliente,
          monto: a.monto_asignado,
          metodo: pago.metodo,
          venta_fecha: venta.fecha,
        }
      })
      .sort((a, b) => b.fecha_pago.localeCompare(a.fecha_pago))
  }

  const deudaTotalActual = (deudaActualRaw as number | null) ?? 0
  const deudaTotalAnterior = (deudaAnteriorRaw as number | null) ?? 0
  const deudaTotalVariacion = deudaTotalAnterior !== 0 ? deudaTotalActual / deudaTotalAnterior - 1 : null

  // Para deudas nuevas: mismo criterio de variación que el resto, pero
  // calculado aparte porque "deuda nueva de la semana" no es una de las
  // métricas que ya bucketeamos arriba (depende de monto_debe actual, que
  // puede cambiar después si se cobra parte de esa venta).
  const deudasNuevasPorSemana = (semana: SemanaRangeConLabel) =>
    ventas.filter((v) => enRango(v.fecha, semana) && v.monto_debe > 0).reduce((s, v) => s + v.monto_debe, 0)
  const deudasNuevasAnterior = anteriorResumen ? deudasNuevasPorSemana(anteriorResumen.semana) : null
  const deudasNuevasPromedio = previas4.length > 0
    ? previas4.reduce((s, r) => s + deudasNuevasPorSemana(r.semana), 0) / previas4.length
    : null

  return {
    semana: semanaSeleccionada,

    cajonesVendidos: actualResumen.cajonesVendidos,
    cajonesVendidosVariacion: calcularVariacion(actualResumen.cajonesVendidos, anteriorResumen?.cajonesVendidos ?? null, promedio((r) => r.cajonesVendidos)),
    cajonesPorProducto,

    facturado: actualResumen.facturado,
    facturadoVariacion: calcularVariacion(actualResumen.facturado, anteriorResumen?.facturado ?? null, promedio((r) => r.facturado)),

    cobradoCaja: actualResumen.cobradoCaja,
    cobradoCajaVariacion: calcularVariacion(actualResumen.cobradoCaja, anteriorResumen?.cobradoCaja ?? null, promedio((r) => r.cobradoCaja)),
    cobradoCajaEfectivo,
    cobradoCajaTransferencia,

    flujoNeto: actualResumen.cobradoCaja - actualResumen.egresos,
    flujoNetoVariacion: calcularVariacion(
      actualResumen.cobradoCaja - actualResumen.egresos,
      anteriorResumen ? anteriorResumen.cobradoCaja - anteriorResumen.egresos : null,
      previas4.length > 0 ? previas4.reduce((s, r) => s + (r.cobradoCaja - r.egresos), 0) / previas4.length : null
    ),

    egresos: actualResumen.egresos,
    egresosVariacion: calcularVariacion(actualResumen.egresos, anteriorResumen?.egresos ?? null, promedio((r) => r.egresos), true),
    egresosPorCategoria,

    deudasNuevas,
    deudasNuevasVariacion: calcularVariacion(deudasNuevas, deudasNuevasAnterior, deudasNuevasPromedio, true),
    deudasNuevasPctSobreFacturado: actualResumen.facturado > 0 ? deudasNuevas / actualResumen.facturado : null,

    deudaTotalActual,
    deudaTotalVariacion,

    produccionTotal: actualResumen.produccionTotal,
    produccionTotalVariacion: calcularVariacion(actualResumen.produccionTotal, anteriorResumen?.produccionTotal ?? null, promedio((r) => r.produccionTotal)),

    ventas: ventasSeleccionada,
    cobros: cobrosSeleccionada,
    egresosList: egresosSeleccionada,
    deudasNuevasList,
    cobrosDeDeudaVieja,
    topDeudores: (topDeudoresRaw ?? []) as ClienteDeuda[],
    produccionDiaria,
    galpones: galpones.map((g) => ({ id: g.id, nombre: g.nombre })),

    evolucion: resumenPorSemana.map((r) => ({
      label: r.semana.label.replace('Semana del ', ''),
      inicio: r.semana.inicio,
      cajones: r.cajonesVendidos,
      facturado: r.facturado,
    })),
  }
}
