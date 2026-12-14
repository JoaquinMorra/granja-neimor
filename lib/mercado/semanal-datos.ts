import type { createClient } from '@/lib/supabase/server'
import { getUltimasSemanas, getSemanaAnterior, type SemanaRange, type SemanaRangeConLabel } from '@/lib/semanal/rango'
import type { MercadoFiado } from '@/types'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

// cajones equivalentes: unidades × (unidades_por_caja / 360) — mismo
// criterio que ya usa MercadoClient.tsx, reproducido acá porque ahí está
// definido local (no exportado).
function cajEquiv(cantidad: number, unidadesPorCaja: number): number {
  return (cantidad * unidadesPorCaja) / 360
}

type Semaforo = 'verde' | 'amarillo' | 'rojo' | 'gris'
export type Variacion = { vsSemanaAnterior: number | null; vsPromedio4Semanas: number | null; semaforo: Semaforo }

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

function enRango(fecha: string, rango: SemanaRange): boolean {
  return fecha >= rango.inicio && fecha <= rango.fin
}

export type Producto = { id: string; codigo: string; nombre: string; unidades_por_caja: number }

export type VentaMercadoFila = {
  id: string
  fecha: string
  producto: string
  cantidad: number
  monto: number
  cierre_id: string
}

export type TransferenciaFila = {
  id: string
  fecha: string
  producto: string
  cantidad: number
}

export type CierreVentaFila = {
  id: string
  fecha: string
  subtotal: number
  cobradoEfectivo: number
  cobradoTransferencia: number
  fiadoGenerado: number
}

export type ProductoBreakdown = {
  producto: Producto
  cajonesVendidos: number
  facturado: number
  pctDelTotal: number
  promedio4Semanas: number | null
  variacionPct: number | null
}

export type StockDiaFila = { fecha: string; porProducto: Record<string, number>; totalCajones: number; agotado: boolean }
export type CobroDiaFila = { fecha: string; efectivo: number; transferencia: number }

export type DatosMercadoSemana = {
  semana: SemanaRangeConLabel

  cajonesVendidos: number
  cajonesVendidosVariacion: Variacion

  facturado: number
  facturadoVariacion: Variacion

  // "Cobrado real": sale de los totales que cada cierre registra
  // (total_efectivo + total_transferencia), NO de Caja — así no se mezcla
  // con los cobros de fiados viejos, que tienen su propia card (ver abajo)
  // y además ahora generan un movimiento de Caja con otra categoría.
  cobradoCaja: number
  cobradoCajaVariacion: Variacion
  cobradoCajaEfectivo: number
  cobradoCajaTransferencia: number

  stockActualCajones: number
  stockActualPorProducto: { producto: string; cajones: number }[]
  stockBajo: boolean

  recibidoDeGranjaCajones: number
  recibidoDeGranjaVariacion: Variacion
  recibidoPorProducto: { producto: string; cajones: number }[]

  fiadoNuevo: number
  fiadoNuevoVariacion: Variacion
  fiadoNuevoPctSobreFacturado: number | null
  fiadoNuevoAlerta: boolean // > 25% de lo facturado

  fiadoCobrado: number
  fiadoCobradoVariacion: Variacion

  saldoFiadoActual: number

  desglosePorProducto: ProductoBreakdown[]

  ventas: VentaMercadoFila[]
  transferencias: TransferenciaFila[]
  cierresVenta: CierreVentaFila[]
  fiadosGenerados: MercadoFiado[]
  fiadosCobrados: MercadoFiado[]
  cobrosPorDia: CobroDiaFila[]
  stockDiario: StockDiaFila[]
  // Catálogo completo (id + nombre) para poder mapear las columnas de la
  // tabla "stock día por día" — stockActualPorProducto no sirve para eso
  // porque viene filtrado (solo productos con stock != 0) y sin id.
  productos: { id: string; nombre: string }[]

  // Indicadores operativos
  diasConStockAgotado: number
  ratioVendidoTransferido: number | null // 1.0 = 100%
  diasRotacionStock: number | null
  productoMasVendido: { producto: string; cajones: number } | null
  productoQueMasCayo: { producto: string; variacionPct: number } | null

  // Para el gráfico de evolución (12 semanas, terminando en la seleccionada)
  evolucion: { label: string; inicio: string; cajones: number; facturado: number }[]
}

const NIVEL_STOCK_BAJO_CAJONES = 10
const UMBRAL_FIADO_ALTO = 0.25 // 25% de lo facturado — alerta especial pedida en la spec

export async function getDatosMercadoSemana(supabase: SupabaseServerClient, semanaSeleccionada: SemanaRangeConLabel): Promise<DatosMercadoSemana> {
  const semanas12 = getUltimasSemanas(12, semanaSeleccionada)
  const semanaAnterior = getSemanaAnterior(semanaSeleccionada)
  const rangoInicio = semanas12[0].inicio
  const rangoFin = semanaSeleccionada.fin

  const [
    { data: productosRaw },
    { data: cierresRaw },
    { data: transferenciasRaw },
    { data: fiadosRaw },
  ] = await Promise.all([
    supabase.from('productos').select('id, codigo, nombre, unidades_por_caja').eq('activo', true).order('codigo'),
    // Sin acotar por fecha: el stock actual es un acumulado de TODA la
    // historia (mismo criterio que ya usa /mercado hoy), así que se trae
    // todo y se filtra por semana en JS para lo que sí es semanal.
    supabase
      .from('puesto_cierres')
      .select('id, fecha, total_efectivo, total_transferencia, items:puesto_cierre_items(producto_id, cantidad, total_linea)')
      .is('deleted_at', null),
    supabase
      .from('puesto_transferencias')
      .select('id, fecha, items:puesto_transferencia_items(producto_id, cantidad)')
      .is('deleted_at', null),
    // mercado_fiados es chica (un puñado de filas por semana a lo sumo) —
    // se trae completa: hace falta sin acotar para el "saldo actual" (es
    // acumulado de siempre), y de ahí se bucketea por semana en JS.
    supabase.from('mercado_fiados').select('*').order('fecha', { ascending: true }),
  ])

  const productos = (productosRaw ?? []) as Producto[]
  const productoPorId = new Map(productos.map((p) => [p.id, p]))
  const nombreProducto = (id: string) => productoPorId.get(id)?.nombre ?? 'Producto eliminado'
  const unidadesPorCaja = (id: string) => productoPorId.get(id)?.unidades_por_caja ?? 360

  const fiados = (fiadosRaw ?? []) as MercadoFiado[]
  const saldoFiadoActual = fiados.reduce((s, f) => s + f.monto, 0)

  // ── Cierres: cabecera (totales declarados) + items aplanados ───────────
  type CierreHeader = { id: string; fecha: string; total_efectivo: number; total_transferencia: number }
  const cierresHeaders: CierreHeader[] = ((cierresRaw ?? []) as any[]).map((c) => ({
    id: c.id, fecha: c.fecha, total_efectivo: c.total_efectivo, total_transferencia: c.total_transferencia,
  }))

  type ItemVenta = { cierre_id: string; fecha: string; producto_id: string; cantidad: number; total_linea: number }
  const itemsVenta: ItemVenta[] = []
  for (const c of (cierresRaw ?? []) as any[]) {
    for (const it of c.items ?? []) {
      itemsVenta.push({ cierre_id: c.id, fecha: c.fecha, producto_id: it.producto_id, cantidad: it.cantidad, total_linea: it.total_linea })
    }
  }

  type ItemTransferencia = { fecha: string; producto_id: string; cantidad: number }
  const itemsTransferencia: ItemTransferencia[] = []
  for (const t of (transferenciasRaw ?? []) as any[]) {
    for (const it of t.items ?? []) {
      itemsTransferencia.push({ fecha: t.fecha, producto_id: it.producto_id, cantidad: it.cantidad })
    }
  }

  // ── Stock actual (acumulado de toda la historia, por producto) ──────────
  const stockPorProductoId: Record<string, number> = {}
  for (const p of productos) stockPorProductoId[p.id] = 0
  for (const it of itemsTransferencia) stockPorProductoId[it.producto_id] = (stockPorProductoId[it.producto_id] ?? 0) + it.cantidad
  for (const it of itemsVenta) stockPorProductoId[it.producto_id] = (stockPorProductoId[it.producto_id] ?? 0) - it.cantidad

  const stockActualPorProducto = productos
    .map((p) => ({ producto: p.nombre, cajones: Math.round(cajEquiv(stockPorProductoId[p.id] ?? 0, p.unidades_por_caja) * 10) / 10 }))
    .filter((s) => s.cajones !== 0)
  const stockActualCajones = productos.reduce((s, p) => s + cajEquiv(stockPorProductoId[p.id] ?? 0, p.unidades_por_caja), 0)

  // ── Bucketear ventas/transferencias/fiados por semana (últimas 12) ──────
  type ResumenSemana = {
    semana: SemanaRangeConLabel
    cajones: number
    facturado: number
    transferidoCajones: number
    cobradoCaja: number
    fiadoNuevo: number
    fiadoCobrado: number
  }
  const resumenPorSemana: ResumenSemana[] = semanas12.map((semana) => {
    const ventasSemana = itemsVenta.filter((v) => enRango(v.fecha, semana))
    const transfSemana = itemsTransferencia.filter((t) => enRango(t.fecha, semana))
    const cierresSemana = cierresHeaders.filter((c) => enRango(c.fecha, semana))
    const fiadosSemana = fiados.filter((f) => enRango(f.fecha, semana))

    const cajones = ventasSemana.reduce((s, v) => s + cajEquiv(v.cantidad, unidadesPorCaja(v.producto_id)), 0)
    const facturado = ventasSemana.reduce((s, v) => s + v.total_linea, 0)
    const transferidoCajones = transfSemana.reduce((s, t) => s + cajEquiv(t.cantidad, unidadesPorCaja(t.producto_id)), 0)
    const cobradoCaja = cierresSemana.reduce((s, c) => s + c.total_efectivo + c.total_transferencia, 0)
    const fiadoNuevo = fiadosSemana.filter((f) => f.tipo === 'generacion').reduce((s, f) => s + f.monto, 0)
    const fiadoCobrado = Math.abs(fiadosSemana.filter((f) => f.tipo === 'cobro').reduce((s, f) => s + f.monto, 0))

    return { semana, cajones, facturado, transferidoCajones, cobradoCaja, fiadoNuevo, fiadoCobrado }
  })

  const actual = resumenPorSemana[resumenPorSemana.length - 1]
  const anterior = resumenPorSemana[resumenPorSemana.length - 2]
  const previas4 = resumenPorSemana.slice(Math.max(0, resumenPorSemana.length - 5), resumenPorSemana.length - 1)
  const promedio = (fn: (r: ResumenSemana) => number) => (previas4.length > 0 ? previas4.reduce((s, r) => s + fn(r), 0) / previas4.length : null)

  // ── Detalle de la semana seleccionada ────────────────────────────────────
  const ventasSeleccionada = itemsVenta.filter((v) => enRango(v.fecha, semanaSeleccionada))
  const transfSeleccionada = itemsTransferencia.filter((t) => enRango(t.fecha, semanaSeleccionada))
  const cierresSeleccionada = cierresHeaders.filter((c) => enRango(c.fecha, semanaSeleccionada))
  const fiadosSeleccionada = fiados.filter((f) => enRango(f.fecha, semanaSeleccionada))
  const fiadosGenerados = fiadosSeleccionada.filter((f) => f.tipo === 'generacion')
  const fiadosCobrados = fiadosSeleccionada.filter((f) => f.tipo === 'cobro')

  const ventasFilas: VentaMercadoFila[] = ventasSeleccionada.map((v, i) => ({
    id: `${v.cierre_id}-${i}`, fecha: v.fecha, producto: nombreProducto(v.producto_id), cantidad: v.cantidad, monto: v.total_linea, cierre_id: v.cierre_id,
  }))
  const transferenciasFilas: TransferenciaFila[] = transfSeleccionada.map((t, i) => ({
    id: `${t.fecha}-${i}`, fecha: t.fecha, producto: nombreProducto(t.producto_id), cantidad: t.cantidad,
  }))
  const fiadoPorCierre = new Map<string, number>()
  for (const f of fiadosGenerados) {
    if (f.cierre_venta_id) fiadoPorCierre.set(f.cierre_venta_id, (fiadoPorCierre.get(f.cierre_venta_id) ?? 0) + f.monto)
  }
  const cierresVentaFilas: CierreVentaFila[] = cierresSeleccionada.map((c) => ({
    id: c.id, fecha: c.fecha,
    subtotal: itemsVenta.filter((v) => v.cierre_id === c.id).reduce((s, v) => s + v.total_linea, 0),
    cobradoEfectivo: c.total_efectivo, cobradoTransferencia: c.total_transferencia,
    fiadoGenerado: fiadoPorCierre.get(c.id) ?? 0,
  }))

  const cobradoCajaEfectivo = cierresSeleccionada.reduce((s, c) => s + c.total_efectivo, 0)
  const cobradoCajaTransferencia = cierresSeleccionada.reduce((s, c) => s + c.total_transferencia, 0)

  const cobrosPorDia: CobroDiaFila[] = (() => {
    const dias: string[] = []
    for (let i = 0; i < 7; i++) {
      const d = new Date(semanaSeleccionada.inicio + 'T12:00:00')
      d.setDate(d.getDate() + i)
      dias.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    }
    return dias.map((fecha) => {
      const c = cierresSeleccionada.find((x) => x.fecha === fecha)
      return { fecha, efectivo: c?.total_efectivo ?? 0, transferencia: c?.total_transferencia ?? 0 }
    })
  })()

  // ── Desglose por producto (semana seleccionada + promedio 4 semanas) ────
  const desglosePorProducto: ProductoBreakdown[] = productos
    .map((p) => {
      const ventasProd = ventasSeleccionada.filter((v) => v.producto_id === p.id)
      const cajonesVendidos = ventasProd.reduce((s, v) => s + cajEquiv(v.cantidad, p.unidades_por_caja), 0)
      const facturado = ventasProd.reduce((s, v) => s + v.total_linea, 0)

      const porSemanaProd = previas4.map((r) =>
        itemsVenta.filter((v) => v.producto_id === p.id && enRango(v.fecha, r.semana)).reduce((s, v) => s + cajEquiv(v.cantidad, p.unidades_por_caja), 0)
      )
      const promedio4Semanas = porSemanaProd.length > 0 ? porSemanaProd.reduce((s, v) => s + v, 0) / porSemanaProd.length : null
      const variacionPct = promedio4Semanas && promedio4Semanas > 0 ? cajonesVendidos / promedio4Semanas - 1 : null

      return { producto: p, cajonesVendidos, facturado, pctDelTotal: 0, promedio4Semanas, variacionPct }
    })
    .filter((d) => d.cajonesVendidos > 0 || (d.promedio4Semanas ?? 0) > 0)
    .sort((a, b) => b.facturado - a.facturado)

  const totalFacturadoDesglose = desglosePorProducto.reduce((s, d) => s + d.facturado, 0)
  for (const d of desglosePorProducto) d.pctDelTotal = totalFacturadoDesglose > 0 ? d.facturado / totalFacturadoDesglose : 0

  // ── Stock día por día (reconstruido: acumulado hasta cada día, no solo
  // lo que entró/salió ESE día) ────────────────────────────────────────────
  const diasSemana: string[] = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(semanaSeleccionada.inicio + 'T12:00:00')
    d.setDate(d.getDate() + i)
    diasSemana.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  const stockDiario: StockDiaFila[] = diasSemana.map((fecha) => {
    const porProducto: Record<string, number> = {}
    let agotado = false
    for (const p of productos) {
      const transfHastaFecha = itemsTransferencia.filter((t) => t.producto_id === p.id && t.fecha <= fecha).reduce((s, t) => s + t.cantidad, 0)
      const ventasHastaFecha = itemsVenta.filter((v) => v.producto_id === p.id && v.fecha <= fecha).reduce((s, v) => s + v.cantidad, 0)
      const stockUnidades = transfHastaFecha - ventasHastaFecha
      const cajones = Math.round(cajEquiv(stockUnidades, p.unidades_por_caja) * 10) / 10
      porProducto[p.id] = cajones
      if (stockUnidades <= 0) agotado = true
    }
    const totalCajones = Object.values(porProducto).reduce((s, v) => s + v, 0)
    return { fecha, porProducto, totalCajones, agotado }
  })

  // ── Indicadores operativos ───────────────────────────────────────────────
  const diasConStockAgotado = stockDiario.filter((d) => d.agotado).length
  const ratioVendidoTransferido = actual.transferidoCajones > 0 ? actual.cajones / actual.transferidoCajones : null
  const diasRotacionStock = actual.cajones > 0 ? stockActualCajones / (actual.cajones / 7) : null
  const productoMasVendido = desglosePorProducto.length > 0
    ? { producto: [...desglosePorProducto].sort((a, b) => b.cajonesVendidos - a.cajonesVendidos)[0].producto.nombre,
        cajones: Math.round([...desglosePorProducto].sort((a, b) => b.cajonesVendidos - a.cajonesVendidos)[0].cajonesVendidos * 10) / 10 }
    : null
  const peorVariacion = desglosePorProducto
    .filter((d) => d.variacionPct !== null)
    .sort((a, b) => (a.variacionPct ?? 0) - (b.variacionPct ?? 0))[0]
  const productoQueMasCayo = peorVariacion && (peorVariacion.variacionPct ?? 0) < 0
    ? { producto: peorVariacion.producto.nombre, variacionPct: peorVariacion.variacionPct! }
    : null

  return {
    semana: semanaSeleccionada,

    cajonesVendidos: actual.cajones,
    cajonesVendidosVariacion: calcularVariacion(actual.cajones, anterior?.cajones ?? null, promedio((r) => r.cajones)),

    facturado: actual.facturado,
    facturadoVariacion: calcularVariacion(actual.facturado, anterior?.facturado ?? null, promedio((r) => r.facturado)),

    cobradoCaja: actual.cobradoCaja,
    cobradoCajaVariacion: calcularVariacion(actual.cobradoCaja, anterior?.cobradoCaja ?? null, promedio((r) => r.cobradoCaja)),
    cobradoCajaEfectivo,
    cobradoCajaTransferencia,

    stockActualCajones: Math.round(stockActualCajones * 10) / 10,
    stockActualPorProducto,
    stockBajo: stockActualCajones < NIVEL_STOCK_BAJO_CAJONES,

    recibidoDeGranjaCajones: actual.transferidoCajones,
    recibidoDeGranjaVariacion: calcularVariacion(actual.transferidoCajones, anterior?.transferidoCajones ?? null, promedio((r) => r.transferidoCajones)),
    recibidoPorProducto: productos
      .map((p) => ({ producto: p.nombre, cajones: transfSeleccionada.filter((t) => t.producto_id === p.id).reduce((s, t) => s + cajEquiv(t.cantidad, p.unidades_por_caja), 0) }))
      .filter((r) => r.cajones > 0),

    fiadoNuevo: actual.fiadoNuevo,
    fiadoNuevoVariacion: calcularVariacion(actual.fiadoNuevo, anterior?.fiadoNuevo ?? null, promedio((r) => r.fiadoNuevo), true),
    fiadoNuevoPctSobreFacturado: actual.facturado > 0 ? actual.fiadoNuevo / actual.facturado : null,
    fiadoNuevoAlerta: actual.facturado > 0 && actual.fiadoNuevo / actual.facturado > UMBRAL_FIADO_ALTO,

    fiadoCobrado: actual.fiadoCobrado,
    fiadoCobradoVariacion: calcularVariacion(actual.fiadoCobrado, anterior?.fiadoCobrado ?? null, promedio((r) => r.fiadoCobrado)),

    saldoFiadoActual,

    desglosePorProducto,

    ventas: ventasFilas,
    transferencias: transferenciasFilas,
    cierresVenta: cierresVentaFilas,
    fiadosGenerados,
    fiadosCobrados,
    cobrosPorDia,
    stockDiario,
    productos: productos.map((p) => ({ id: p.id, nombre: p.nombre })),

    diasConStockAgotado,
    ratioVendidoTransferido,
    diasRotacionStock,
    productoMasVendido,
    productoQueMasCayo,

    evolucion: resumenPorSemana.map((r) => ({
      label: r.semana.label.replace('Semana del ', ''),
      inicio: r.semana.inicio,
      cajones: Math.round(r.cajones * 10) / 10,
      facturado: r.facturado,
    })),
  }
}
