'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { formatearPeso, formatearFecha, sumarDias } from '@/lib/utils'
import type { DatosMercadoSemana, Variacion } from '@/lib/mercado/semanal-datos'
import KPICardSemanal from '@/components/semanal/KPICardSemanal'
import GraficoEvolucionSemanal from '@/components/semanal/GraficoEvolucionSemanal'
import {
  ChevronLeft, ChevronRight, CalendarDays, ChevronDown, ChevronUp, AlertTriangle,
  ShoppingBag, Truck, HandCoins, Package, ArrowLeft,
} from 'lucide-react'

type Props = {
  datos: DatosMercadoSemana
  hoy: string
  esSemanaActual: boolean
  haySemanaSiguiente: boolean
  semanaSiguienteInicio: string | null
}

type Seccion = 'cierres' | 'transferencias' | 'fiadosNuevos' | 'fiadosCobrados' | 'cobrosPorDia' | 'stock'

function semaforoDesdeVariacion(pct: number | null, invertido: boolean): Variacion['semaforo'] {
  if (pct === null) return 'gris'
  const favorable = invertido ? -pct : pct
  return favorable > 0.05 ? 'verde' : favorable < -0.05 ? 'rojo' : 'amarillo'
}

function fmtPct(pct: number | null): string {
  if (pct === null) return '—'
  return `${pct > 0 ? '+' : ''}${(pct * 100).toFixed(0)}%`
}

export default function MercadoSemanalClient({ datos, hoy, esSemanaActual, haySemanaSiguiente, semanaSiguienteInicio }: Props) {
  const router = useRouter()
  const [seccionAbierta, setSeccionAbierta] = useState<Seccion | null>(null)
  const [mostrarCalendario, setMostrarCalendario] = useState(false)
  const [fechaElegida, setFechaElegida] = useState(datos.semana.inicio)

  function irASemana(inicio: string) {
    router.push(`/mercado/semanal?inicio=${inicio}`)
  }
  function toggleSeccion(s: Seccion) {
    setSeccionAbierta((prev) => (prev === s ? null : s))
  }

  const stockVariacionCard: Variacion = { vsSemanaAnterior: null, vsPromedio4Semanas: null, semaforo: datos.stockBajo ? 'rojo' : 'verde' }
  const saldoFiadoVariacionCard: Variacion = { vsSemanaAnterior: null, vsPromedio4Semanas: null, semaforo: datos.saldoFiadoActual > 0 ? 'amarillo' : 'verde' }
  const fiadoNuevoVariacionCard: Variacion = datos.fiadoNuevoAlerta
    ? { ...datos.fiadoNuevoVariacion, semaforo: 'rojo' }
    : datos.fiadoNuevoVariacion

  return (
    <div className="space-y-6 pb-10">
      {/* Header + navegación */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <Link href="/mercado" className="text-sm text-slate-500 hover:text-slate-700 flex items-center gap-1.5 mb-1">
            <ArrowLeft size={14} /> Movimientos del Mercado
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Mercado — Control Semanal</h1>
          <p className="text-sm text-slate-500 mt-0.5">{datos.semana.label} de {new Date(datos.semana.inicio + 'T12:00:00').getFullYear()}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => irASemana(sumarDias(datos.semana.inicio, -7))} className="btn-secondary flex items-center gap-1.5 text-sm">
            <ChevronLeft size={15} /> Semana anterior
          </button>
          {haySemanaSiguiente && semanaSiguienteInicio && (
            <button onClick={() => irASemana(semanaSiguienteInicio)} className="btn-secondary flex items-center gap-1.5 text-sm">
              Siguiente <ChevronRight size={15} />
            </button>
          )}
          {!esSemanaActual && (
            <button onClick={() => irASemana(hoy)} className="btn-primary text-sm">Semana actual</button>
          )}
          <button
            onClick={() => setMostrarCalendario((v) => !v)}
            className={`flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg transition-colors ${mostrarCalendario ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >
            <CalendarDays size={15} />
          </button>
        </div>
      </div>

      {mostrarCalendario && (
        <div className="card p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Elegir cualquier fecha (se usa la semana que la contiene)</label>
            <input type="date" value={fechaElegida} onChange={(e) => setFechaElegida(e.target.value)} className="input" />
          </div>
          <button onClick={() => irASemana(fechaElegida)} className="btn-primary">Ir</button>
        </div>
      )}

      {/* KPIs fila 1 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICardSemanal titulo="Cajones vendidos" valor={datos.cajonesVendidos.toFixed(1)} variacion={datos.cajonesVendidosVariacion} />
        <KPICardSemanal titulo="Facturado (vendido)" valor={formatearPeso(datos.facturado)} variacion={datos.facturadoVariacion} sublabel="Cobrado o fiado" />
        <KPICardSemanal
          titulo="Cobrado real"
          valor={formatearPeso(datos.cobradoCaja)}
          variacion={datos.cobradoCajaVariacion}
          sublabel="Efectivo + transferencia"
          detalle={[
            { label: 'Efectivo', valor: formatearPeso(datos.cobradoCajaEfectivo) },
            { label: 'Transferencia', valor: formatearPeso(datos.cobradoCajaTransferencia) },
          ]}
        />
        <KPICardSemanal
          titulo="Stock actual"
          valor={`${datos.stockActualCajones.toFixed(1)} cj`}
          variacion={stockVariacionCard}
          sublabel={datos.stockBajo ? '⚠ Nivel bajo (< 10 cj)' : 'Snapshot a hoy'}
          notaVariacionSecundaria=" "
          detalle={datos.stockActualPorProducto.map((s) => ({ label: s.producto, valor: `${s.cajones} cj` }))}
        />
      </div>

      {/* KPIs fila 2 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICardSemanal
          titulo="Recibido de Granja"
          valor={`${datos.recibidoDeGranjaCajones.toFixed(1)} cj`}
          variacion={datos.recibidoDeGranjaVariacion}
          detalle={datos.recibidoPorProducto.map((r) => ({ label: r.producto, valor: `${r.cajones.toFixed(1)} cj` }))}
        />
        <KPICardSemanal
          titulo="Fiado nuevo esta semana"
          valor={formatearPeso(datos.fiadoNuevo)}
          variacion={fiadoNuevoVariacionCard}
          sublabel={
            datos.fiadoNuevoAlerta
              ? `⚠ ${((datos.fiadoNuevoPctSobreFacturado ?? 0) * 100).toFixed(0)}% de lo vendido quedó fiado. Revisá cobranza.`
              : datos.fiadoNuevoPctSobreFacturado !== null
                ? `${(datos.fiadoNuevoPctSobreFacturado * 100).toFixed(0)}% de lo vendido`
                : undefined
          }
        />
        <KPICardSemanal titulo="Fiado cobrado esta semana" valor={formatearPeso(datos.fiadoCobrado)} variacion={datos.fiadoCobradoVariacion} sublabel="Deudas viejas recuperadas" />
        <KPICardSemanal
          titulo="Saldo fiado actual"
          valor={formatearPeso(datos.saldoFiadoActual)}
          variacion={saldoFiadoVariacionCard}
          sublabel="Acumulado a hoy (no del período)"
          notaVariacionSecundaria=" "
        />
      </div>

      {/* Desglose por producto */}
      <div className="card p-5">
        <h3 className="font-semibold text-slate-800 mb-1">Desglose por tipo de producto — {datos.semana.label.replace('Semana del ', 'semana del ')}</h3>
        <p className="text-xs text-slate-400 mb-3">Qué se vendió más, qué creció y qué cayó vs el promedio de las últimas 4 semanas.</p>
        {datos.desglosePorProducto.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6">Sin ventas en esta semana</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="table-th">Producto</th>
                  <th className="table-th text-right">Cajones</th>
                  <th className="table-th text-right">Facturado</th>
                  <th className="table-th text-right">% del total</th>
                  <th className="table-th text-right">Prom. 4 sem.</th>
                  <th className="table-th text-right">Variación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {datos.desglosePorProducto.map((d) => (
                  <tr key={d.producto.id}>
                    <td className="table-td font-medium">{d.producto.nombre}</td>
                    <td className="table-td text-right">{d.cajonesVendidos.toFixed(1)}</td>
                    <td className="table-td text-right">{formatearPeso(d.facturado)}</td>
                    <td className="table-td text-right">{(d.pctDelTotal * 100).toFixed(0)}%</td>
                    <td className="table-td text-right text-slate-500">{d.promedio4Semanas !== null ? d.promedio4Semanas.toFixed(1) : '—'}</td>
                    <td className={`table-td text-right font-medium ${d.variacionPct !== null && d.variacionPct > 0 ? 'text-green-700' : d.variacionPct !== null && d.variacionPct < 0 ? 'text-red-700' : 'text-slate-400'}`}>
                      {fmtPct(d.variacionPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 font-semibold">
                  <td className="table-td">TOTAL</td>
                  <td className="table-td text-right">{datos.cajonesVendidos.toFixed(1)}</td>
                  <td className="table-td text-right">{formatearPeso(datos.facturado)}</td>
                  <td className="table-td text-right">100%</td>
                  <td className="table-td" colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Gráfico de evolución */}
      <div className="card p-5">
        <h3 className="font-semibold text-slate-800 mb-1">Evolución — últimas 12 semanas</h3>
        <p className="text-xs text-slate-400 mb-3">Cajones vendidos (izq.) y facturación (der.) en el Mercado · banda celeste = semana seleccionada</p>
        <GraficoEvolucionSemanal data={datos.evolucion} semanaSeleccionadaInicio={datos.semana.inicio} />
      </div>

      {/* Indicadores operativos */}
      <div className="card p-5">
        <h3 className="font-semibold text-slate-800 mb-3">Indicadores operativos del Mercado</h3>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <p className="text-xs text-slate-400">% fiado sobre vendido</p>
            <p className={`text-xl font-bold ${datos.fiadoNuevoAlerta ? 'text-red-700' : 'text-slate-800'}`}>
              {datos.fiadoNuevoPctSobreFacturado !== null ? `${(datos.fiadoNuevoPctSobreFacturado * 100).toFixed(0)}%` : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Días con stock agotado</p>
            <p className={`text-xl font-bold ${datos.diasConStockAgotado > 0 ? 'text-red-700' : 'text-slate-800'}`}>{datos.diasConStockAgotado} / 7</p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Vendido / transferido</p>
            <p className="text-xl font-bold text-slate-800">{datos.ratioVendidoTransferido !== null ? `${(datos.ratioVendidoTransferido * 100).toFixed(0)}%` : '—'}</p>
            {datos.ratioVendidoTransferido !== null && (
              <p className="text-[11px] text-slate-400">{datos.ratioVendidoTransferido > 1 ? 'Consumió stock previo' : 'El stock se acumuló'}</p>
            )}
          </div>
          <div>
            <p className="text-xs text-slate-400">Días de rotación de stock</p>
            <p className={`text-xl font-bold ${datos.diasRotacionStock !== null && datos.diasRotacionStock < 2 ? 'text-red-700' : 'text-slate-800'}`}>
              {datos.diasRotacionStock !== null ? datos.diasRotacionStock.toFixed(1) : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Producto más vendido</p>
            <p className="text-lg font-bold text-slate-800">{datos.productoMasVendido ? datos.productoMasVendido.producto : '—'}</p>
            {datos.productoMasVendido && <p className="text-[11px] text-slate-400">{datos.productoMasVendido.cajones} cj</p>}
          </div>
          <div>
            <p className="text-xs text-slate-400">Producto que más cayó</p>
            <p className="text-lg font-bold text-red-700">{datos.productoQueMasCayo ? datos.productoQueMasCayo.producto : '—'}</p>
            {datos.productoQueMasCayo && <p className="text-[11px] text-red-500">{fmtPct(datos.productoQueMasCayo.variacionPct)} vs prom.</p>}
          </div>
        </div>
      </div>

      {/* Secciones expandibles */}
      <div className="space-y-3">
        {/* Cierres de venta */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('cierres')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><ShoppingBag size={16} className="text-slate-400" /> Cierres de venta del período ({datos.cierresVenta.length})</span>
            {seccionAbierta === 'cierres' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'cierres' && (
            <div className="border-t border-slate-100 p-4">
              {datos.cierresVenta.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th text-right">Subtotal</th>
                        <th className="table-th text-right">Cobrado efvo.</th>
                        <th className="table-th text-right">Cobrado transf.</th>
                        <th className="table-th text-right">Fiado generado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.cierresVenta.map((c) => (
                        <tr key={c.id}>
                          <td className="table-td">{formatearFecha(c.fecha)}</td>
                          <td className="table-td text-right">{formatearPeso(c.subtotal)}</td>
                          <td className="table-td text-right">{formatearPeso(c.cobradoEfectivo)}</td>
                          <td className="table-td text-right">{formatearPeso(c.cobradoTransferencia)}</td>
                          <td className={`table-td text-right ${c.fiadoGenerado > 0 ? 'text-amber-700 font-medium' : 'text-slate-400'}`}>
                            {c.fiadoGenerado > 0 ? formatearPeso(c.fiadoGenerado) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Transferencias */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('transferencias')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><Truck size={16} className="text-slate-400" /> Transferencias recibidas desde Granja ({datos.transferencias.length})</span>
            {seccionAbierta === 'transferencias' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'transferencias' && (
            <div className="border-t border-slate-100 p-4">
              {datos.transferencias.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th">Producto</th>
                        <th className="table-th text-right">Cantidad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.transferencias.map((t) => (
                        <tr key={t.id}>
                          <td className="table-td">{formatearFecha(t.fecha)}</td>
                          <td className="table-td">{t.producto}</td>
                          <td className="table-td text-right">{t.cantidad}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Fiados generados */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('fiadosNuevos')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><HandCoins size={16} className="text-slate-400" /> Fiados generados esta semana ({datos.fiadosGenerados.length})</span>
            {seccionAbierta === 'fiadosNuevos' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'fiadosNuevos' && (
            <div className="border-t border-slate-100 p-4">
              {datos.fiadosGenerados.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th text-right">Monto</th>
                        <th className="table-th">Notas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.fiadosGenerados.map((f) => (
                        <tr key={f.id}>
                          <td className="table-td">{formatearFecha(f.fecha)}</td>
                          <td className="table-td text-right text-amber-700 font-medium">{formatearPeso(f.monto)}</td>
                          <td className="table-td text-slate-500">{f.notas ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 font-semibold">
                        <td className="table-td">Total</td>
                        <td className="table-td text-right">{formatearPeso(datos.fiadosGenerados.reduce((s, f) => s + f.monto, 0))}</td>
                        <td className="table-td"></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Fiados cobrados */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('fiadosCobrados')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><HandCoins size={16} className="text-slate-400" /> Cobros de fiados viejos esta semana ({datos.fiadosCobrados.length})</span>
            {seccionAbierta === 'fiadosCobrados' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'fiadosCobrados' && (
            <div className="border-t border-slate-100 p-4">
              {datos.fiadosCobrados.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th text-right">Monto</th>
                        <th className="table-th">Notas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.fiadosCobrados.map((f) => (
                        <tr key={f.id}>
                          <td className="table-td">{formatearFecha(f.fecha)}</td>
                          <td className="table-td text-right text-green-700 font-medium">{formatearPeso(Math.abs(f.monto))}</td>
                          <td className="table-td text-slate-500">{f.notas ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 font-semibold">
                        <td className="table-td">Total</td>
                        <td className="table-td text-right">{formatearPeso(Math.abs(datos.fiadosCobrados.reduce((s, f) => s + f.monto, 0)))}</td>
                        <td className="table-td"></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cobros por día */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('cobrosPorDia')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><ShoppingBag size={16} className="text-slate-400" /> Cobros efectivo / transferencia por día</span>
            {seccionAbierta === 'cobrosPorDia' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'cobrosPorDia' && (
            <div className="border-t border-slate-100 p-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="table-th">Día</th>
                    <th className="table-th text-right">Efectivo</th>
                    <th className="table-th text-right">Transferencia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {datos.cobrosPorDia.map((d) => (
                    <tr key={d.fecha}>
                      <td className="table-td">{formatearFecha(d.fecha)}</td>
                      <td className="table-td text-right">{d.fecha > hoy ? '—' : formatearPeso(d.efectivo)}</td>
                      <td className="table-td text-right">{d.fecha > hoy ? '—' : formatearPeso(d.transferencia)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 font-semibold">
                    <td className="table-td">Total</td>
                    <td className="table-td text-right">{formatearPeso(datos.cobrosPorDia.reduce((s, d) => s + d.efectivo, 0))}</td>
                    <td className="table-td text-right">{formatearPeso(datos.cobrosPorDia.reduce((s, d) => s + d.transferencia, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Stock día por día */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('stock')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><Package size={16} className="text-slate-400" /> Stock día por día</span>
            {seccionAbierta === 'stock' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'stock' && (() => {
            const columnas = datos.productos.filter((p) => datos.stockDiario.some((d) => (d.porProducto[p.id] ?? 0) !== 0))
            return (
              <div className="border-t border-slate-100 p-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="table-th">Día</th>
                      {columnas.map((p) => (
                        <th key={p.id} className="table-th text-right">{p.nombre}</th>
                      ))}
                      <th className="table-th text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {datos.stockDiario.map((dia) => (
                      <tr key={dia.fecha} className={dia.agotado && dia.fecha <= hoy ? 'bg-red-50' : ''}>
                        <td className="table-td">
                          {formatearFecha(dia.fecha)}
                          {dia.agotado && dia.fecha <= hoy && <AlertTriangle size={12} className="inline ml-1.5 text-red-500" />}
                        </td>
                        {columnas.map((p) => (
                          <td key={p.id} className="table-td text-right">
                            {dia.fecha > hoy ? '—' : (dia.porProducto[p.id] ?? 0).toFixed(1)}
                          </td>
                        ))}
                        <td className="table-td text-right font-medium">{dia.fecha > hoy ? '—' : dia.totalCajones.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[11px] text-slate-400 mt-2">Filas en rojo: algún producto llegó a 0 unidades ese día.</p>
              </div>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
