'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatearPeso, formatearFecha, sumarDias } from '@/lib/utils'
import type { DatosSemana, Variacion } from '@/lib/semanal/datos'
import KPICardSemanal from '@/components/semanal/KPICardSemanal'
import GraficoEvolucionSemanal from '@/components/semanal/GraficoEvolucionSemanal'
import {
  ChevronLeft, ChevronRight, CalendarDays, ChevronDown, ChevronUp, AlertTriangle,
  ShoppingCart, Wallet, Receipt, CreditCard, Egg,
} from 'lucide-react'

type Props = {
  datos: DatosSemana
  hoy: string
  esSemanaActual: boolean
  haySemanaSiguiente: boolean
  semanaSiguienteInicio: string | null
}

type Seccion = 'ventas' | 'cobros' | 'egresos' | 'deudas' | 'produccion'

function semaforoDesdeVariacion(pct: number | null, invertido: boolean): Variacion['semaforo'] {
  if (pct === null) return 'gris'
  const favorable = invertido ? -pct : pct
  return favorable > 0.05 ? 'verde' : favorable < -0.05 ? 'rojo' : 'amarillo'
}

export default function SemanalClient({ datos, hoy, esSemanaActual, haySemanaSiguiente, semanaSiguienteInicio }: Props) {
  const router = useRouter()
  const [seccionAbierta, setSeccionAbierta] = useState<Seccion | null>(null)
  const [mostrarCalendario, setMostrarCalendario] = useState(false)
  const [fechaElegida, setFechaElegida] = useState(datos.semana.inicio)

  function irASemana(inicio: string) {
    router.push(`/semanal?inicio=${inicio}`)
  }

  function toggleSeccion(s: Seccion) {
    setSeccionAbierta((prev) => (prev === s ? null : s))
  }

  const deudaTotalVariacionCard: Variacion = {
    vsSemanaAnterior: datos.deudaTotalVariacion,
    vsPromedio4Semanas: null,
    semaforo: semaforoDesdeVariacion(datos.deudaTotalVariacion, true),
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header + navegación */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Control Semanal</h1>
          <p className="text-sm text-slate-500 mt-0.5">{datos.semana.label} de {new Date(datos.semana.inicio + 'T12:00:00').getFullYear()}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => irASemana(sumarDias(datos.semana.inicio, -7))}
            className="btn-secondary flex items-center gap-1.5 text-sm"
          >
            <ChevronLeft size={15} /> Semana anterior
          </button>
          {haySemanaSiguiente && semanaSiguienteInicio && (
            <button
              onClick={() => irASemana(semanaSiguienteInicio)}
              className="btn-secondary flex items-center gap-1.5 text-sm"
            >
              Siguiente <ChevronRight size={15} />
            </button>
          )}
          {!esSemanaActual && (
            <button onClick={() => irASemana(hoy)} className="btn-primary text-sm">
              Semana actual
            </button>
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
        <KPICardSemanal
          titulo="Cajones vendidos"
          valor={datos.cajonesVendidos.toFixed(1)}
          variacion={datos.cajonesVendidosVariacion}
          detalle={datos.cajonesPorProducto.map((p) => ({ label: p.producto, valor: `${p.cantidad} cj` }))}
        />
        <KPICardSemanal
          titulo="Facturado"
          valor={formatearPeso(datos.facturado)}
          variacion={datos.facturadoVariacion}
        />
        <KPICardSemanal
          titulo="Cobrado"
          valor={formatearPeso(datos.cobradoCaja)}
          variacion={datos.cobradoCajaVariacion}
          detalle={[
            { label: 'Efectivo', valor: formatearPeso(datos.cobradoCajaEfectivo) },
            { label: 'Transferencia', valor: formatearPeso(datos.cobradoCajaTransferencia) },
          ]}
        />
        <KPICardSemanal
          titulo="Flujo neto"
          valor={formatearPeso(datos.flujoNeto)}
          variacion={datos.flujoNetoVariacion}
          sublabel="Cobrado − Egresos"
        />
      </div>

      {/* KPIs fila 2 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICardSemanal
          titulo="Egresos"
          valor={formatearPeso(datos.egresos)}
          variacion={datos.egresosVariacion}
          detalle={datos.egresosPorCategoria.slice(0, 3).map((c) => ({ label: c.categoria, valor: formatearPeso(c.monto) }))}
        />
        <KPICardSemanal
          titulo="Deudas nuevas"
          valor={formatearPeso(datos.deudasNuevas)}
          variacion={datos.deudasNuevasVariacion}
          sublabel={
            datos.deudasNuevasPctSobreFacturado !== null && datos.deudasNuevasPctSobreFacturado > 0.25
              ? `⚠ ${(datos.deudasNuevasPctSobreFacturado * 100).toFixed(0)}% de lo vendido quedó sin cobrar`
              : datos.deudasNuevasPctSobreFacturado !== null
                ? `${(datos.deudasNuevasPctSobreFacturado * 100).toFixed(0)}% de lo vendido`
                : undefined
          }
        />
        <KPICardSemanal
          titulo="Deuda total pendiente"
          valor={formatearPeso(datos.deudaTotalActual)}
          variacion={deudaTotalVariacionCard}
          sublabel="Snapshot a hoy"
          notaVariacionSecundaria="vs cierre semana anterior"
        />
        <KPICardSemanal
          titulo="Producción"
          valor={`${datos.produccionTotal.toLocaleString('es-AR')} hv`}
          variacion={datos.produccionTotalVariacion}
        />
      </div>

      {/* Gráfico de evolución */}
      <div className="card p-5">
        <h3 className="font-semibold text-slate-800 mb-1">Evolución — últimas 12 semanas</h3>
        <p className="text-xs text-slate-400 mb-3">Cajones vendidos (izq.) y facturación (der.) · línea punteada = promedio del período · banda celeste = semana seleccionada</p>
        <GraficoEvolucionSemanal data={datos.evolucion} semanaSeleccionadaInicio={datos.semana.inicio} />
      </div>

      {/* Secciones expandibles */}
      <div className="space-y-3">
        {/* Ventas */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('ventas')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><ShoppingCart size={16} className="text-slate-400" /> Ventas de la semana ({datos.ventas.length})</span>
            {seccionAbierta === 'ventas' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'ventas' && (
            <div className="border-t border-slate-100 p-4">
              {datos.ventas.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th">Cliente</th>
                        <th className="table-th">Producto</th>
                        <th className="table-th text-right">Cantidad</th>
                        <th className="table-th text-right">Monto</th>
                        <th className="table-th">Método</th>
                        <th className="table-th">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.ventas.map((v) => (
                        <tr key={v.id}>
                          <td className="table-td">{formatearFecha(v.fecha)}</td>
                          <td className="table-td">{v.cliente}</td>
                          <td className="table-td">{v.producto ?? v.tipo_venta}</td>
                          <td className="table-td text-right">{v.cantidad}</td>
                          <td className="table-td text-right">{formatearPeso(v.monto)}</td>
                          <td className="table-td">{v.metodo_pago ?? '—'}</td>
                          <td className="table-td">{v.estado}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 font-semibold">
                        <td className="table-td" colSpan={4}>Total</td>
                        <td className="table-td text-right">{formatearPeso(datos.ventas.reduce((s, v) => s + v.monto, 0))}</td>
                        <td className="table-td" colSpan={2}></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cobros */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('cobros')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><Wallet size={16} className="text-slate-400" /> Cobros de la semana ({datos.cobros.length})</span>
            {seccionAbierta === 'cobros' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'cobros' && (
            <div className="border-t border-slate-100 p-4">
              {datos.cobros.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th">Categoría</th>
                        <th className="table-th">Descripción</th>
                        <th className="table-th">Método</th>
                        <th className="table-th text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.cobros.map((c) => (
                        <tr key={c.id}>
                          <td className="table-td">{formatearFecha(c.fecha)}</td>
                          <td className="table-td">{c.categoria}</td>
                          <td className="table-td">{c.descripcion ?? '—'}</td>
                          <td className="table-td">{c.medio_pago === 'TRANSFERENCIA' ? 'Transf.' : 'Efectivo'}</td>
                          <td className="table-td text-right">{formatearPeso(c.monto)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 font-semibold">
                        <td className="table-td" colSpan={4}>Total</td>
                        <td className="table-td text-right">{formatearPeso(datos.cobros.reduce((s, c) => s + c.monto, 0))}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Egresos */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('egresos')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><Receipt size={16} className="text-slate-400" /> Egresos de la semana ({datos.egresosList.length})</span>
            {seccionAbierta === 'egresos' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'egresos' && (
            <div className="border-t border-slate-100 p-4">
              {datos.egresosList.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">Sin datos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100">
                        <th className="table-th">Fecha</th>
                        <th className="table-th">Categoría</th>
                        <th className="table-th">Descripción</th>
                        <th className="table-th">Método</th>
                        <th className="table-th text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {datos.egresosList.map((c) => (
                        <tr key={c.id}>
                          <td className="table-td">{formatearFecha(c.fecha)}</td>
                          <td className="table-td">{c.categoria}</td>
                          <td className="table-td">{c.descripcion ?? '—'}</td>
                          <td className="table-td">{c.medio_pago === 'TRANSFERENCIA' ? 'Transf.' : 'Efectivo'}</td>
                          <td className="table-td text-right">{formatearPeso(c.monto)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-slate-200 font-semibold">
                        <td className="table-td" colSpan={4}>Total</td>
                        <td className="table-td text-right">{formatearPeso(datos.egresosList.reduce((s, c) => s + c.monto, 0))}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Deudas */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('deudas')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><CreditCard size={16} className="text-slate-400" /> Deudas</span>
            {seccionAbierta === 'deudas' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'deudas' && (
            <div className="border-t border-slate-100 p-4 space-y-6">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Nuevas deudas de la semana ({datos.deudasNuevasList.length})</p>
                {datos.deudasNuevasList.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-3">Sin datos</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="table-th">Fecha</th>
                          <th className="table-th">Cliente</th>
                          <th className="table-th text-right">Debe</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {datos.deudasNuevasList.map((v) => (
                          <tr key={v.id}>
                            <td className="table-td">{formatearFecha(v.fecha)}</td>
                            <td className="table-td">{v.cliente}</td>
                            <td className="table-td text-right">{formatearPeso(v.monto_debe)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Cobros de deudas viejas ({datos.cobrosDeDeudaVieja.length})</p>
                {datos.cobrosDeDeudaVieja.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-3">Sin datos</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="table-th">Fecha de pago</th>
                          <th className="table-th">Cliente</th>
                          <th className="table-th">Venta original</th>
                          <th className="table-th">Método</th>
                          <th className="table-th text-right">Monto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {datos.cobrosDeDeudaVieja.map((c, i) => (
                          <tr key={i}>
                            <td className="table-td">{formatearFecha(c.fecha_pago)}</td>
                            <td className="table-td">{c.cliente}</td>
                            <td className="table-td text-slate-500">{formatearFecha(c.venta_fecha)}</td>
                            <td className="table-td">{c.metodo}</td>
                            <td className="table-td text-right">{formatearPeso(c.monto)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Top 10 clientes con mayor deuda (a hoy)</p>
                {datos.topDeudores.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-3">Sin deudores</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-slate-50">
                        {datos.topDeudores.map((d) => (
                          <tr key={d.cliente}>
                            <td className="py-1.5 text-slate-600">{d.cliente}</td>
                            <td className="py-1.5 text-right font-medium">{formatearPeso(d.saldo)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Producción diaria */}
        <div className="card overflow-hidden">
          <button onClick={() => toggleSeccion('produccion')} className="w-full flex items-center justify-between p-4 hover:bg-slate-50">
            <span className="font-semibold text-slate-800 flex items-center gap-2"><Egg size={16} className="text-slate-400" /> Producción diaria de la semana</span>
            {seccionAbierta === 'produccion' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {seccionAbierta === 'produccion' && (
            <div className="border-t border-slate-100 p-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="table-th">Día</th>
                    {datos.galpones.map((g) => (
                      <th key={g.id} className="table-th text-right">{g.nombre}</th>
                    ))}
                    <th className="table-th text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {datos.produccionDiaria.map((dia) => {
                    const faltaCarga = dia.total === 0 && dia.fecha <= hoy
                    return (
                      <tr key={dia.fecha} className={faltaCarga ? 'bg-amber-50' : ''}>
                        <td className="table-td">
                          {formatearFecha(dia.fecha)}
                          {faltaCarga && <AlertTriangle size={12} className="inline ml-1.5 text-amber-500" />}
                        </td>
                        {datos.galpones.map((g) => (
                          <td key={g.id} className="table-td text-right">
                            {dia.fecha > hoy ? '—' : (dia.porGalpon[g.id] ?? 0).toLocaleString('es-AR')}
                          </td>
                        ))}
                        <td className="table-td text-right font-medium">{dia.fecha > hoy ? '—' : dia.total.toLocaleString('es-AR')}</td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 font-semibold">
                    <td className="table-td">Total</td>
                    {datos.galpones.map((g) => (
                      <td key={g.id} className="table-td text-right">
                        {datos.produccionDiaria.reduce((s, d) => s + (d.porGalpon[g.id] ?? 0), 0).toLocaleString('es-AR')}
                      </td>
                    ))}
                    <td className="table-td text-right">{datos.produccionTotal.toLocaleString('es-AR')}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
