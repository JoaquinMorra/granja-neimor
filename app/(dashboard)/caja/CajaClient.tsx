'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { Caja, CajaConSaldoAcumulado, SaldosCaja } from '@/types'
import {
  formatearFecha, formatearPeso, CATEGORIAS_INGRESO, CATEGORIAS_EGRESO,
  TODAS_CATEGORIAS_CAJA, hoyISO, sumarDias,
} from '@/lib/utils'
import { exportarCajaCSV } from '@/lib/caja/exportar-csv'
import { useToast } from '@/components/ui/ToastProvider'
import {
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import {
  Plus, X, TrendingUp, TrendingDown, Wallet, ArrowLeftRight, Pencil, Trash2,
  AlertTriangle, ClipboardCheck, Download, ChevronDown, Search, SlidersHorizontal,
} from 'lucide-react'
import CajaMobileView from './CajaMobileView'

type Periodo = { inicio: string; fin: string; label: string }
type Filtros = { tipo: string; categorias: string[]; medios: string[]; q: string }

type Props = {
  movimientos: Caja[]
  movimientosTabla: CajaConSaldoAcumulado[]
  resumenMensual: { fecha: string; tipo: string; monto: number }[]
  periodoLabel: string
  periodoInicio: string
  periodoFin: string
  periodos: Periodo[]
  cantFuturas: number
  esPersonalizado: boolean
  rangoDesdeUltimoCierre: { inicio: string; fin: string } | null
  ultimoCierreFechaCierre: string | null
  saldosCaja: SaldosCaja
  filtros: Filtros
}

function NuevoMovimientoModal({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    fecha: hoyISO(),
    tipo: 'INGRESO' as 'INGRESO' | 'EGRESO',
    medio_pago: 'EFECTIVO' as 'EFECTIVO' | 'TRANSFERENCIA',
    categoria: '',
    descripcion: '',
    monto: '',
  })

  const categorias = form.tipo === 'INGRESO' ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO

  function handleTipoChange(tipo: 'INGRESO' | 'EGRESO') {
    setForm((prev) => ({ ...prev, tipo, categoria: '' }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.categoria) { setError('Seleccioná una categoría.'); return }
    if (!form.monto || parseFloat(form.monto) <= 0) { setError('El monto debe ser mayor a 0.'); return }

    setLoading(true)
    setError(null)
    const supabase = createClient()
    const { error: err } = await supabase.from('caja').insert({
      fecha: form.fecha,
      tipo: form.tipo,
      medio_pago: form.medio_pago,
      categoria: form.categoria,
      descripcion: form.descripcion || null,
      monto: parseFloat(form.monto),
    })

    if (err) { setError(err.message); setLoading(false); return }
    router.refresh()
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-content">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800">Nuevo movimiento</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Fecha</label>
              <input type="date" value={form.fecha}
                onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))}
                className="input" required />
            </div>
            <div>
              <label className="label">Tipo</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleTipoChange('INGRESO')}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.tipo === 'INGRESO' ? 'bg-green-600 text-white border-green-600' : 'bg-white text-slate-700 border-slate-300 hover:border-green-400'}`}>
                  INGRESO
                </button>
                <button type="button" onClick={() => handleTipoChange('EGRESO')}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.tipo === 'EGRESO' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300 hover:border-red-400'}`}>
                  EGRESO
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="label">Medio de pago</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setForm((p) => ({ ...p, medio_pago: 'EFECTIVO' }))}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.medio_pago === 'EFECTIVO' ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-300 hover:border-slate-500'}`}>
                Efectivo
              </button>
              <button type="button" onClick={() => setForm((p) => ({ ...p, medio_pago: 'TRANSFERENCIA' }))}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.medio_pago === 'TRANSFERENCIA' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'}`}>
                Transferencia
              </button>
            </div>
          </div>

          <div>
            <label className="label">Categoría</label>
            <select value={form.categoria} onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}
              className="input" required>
              <option value="">Seleccioná una categoría</option>
              {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label className="label">Descripción (opcional)</label>
            <input type="text" value={form.descripcion}
              onChange={(e) => setForm((p) => ({ ...p, descripcion: e.target.value }))}
              className="input" placeholder="Detalle del movimiento..." />
          </div>

          <div>
            <label className="label">Monto ($)</label>
            <input type="number" min="0" step="0.01" value={form.monto}
              onChange={(e) => setForm((p) => ({ ...p, monto: e.target.value }))}
              className="input" placeholder="0" required />
          </div>

          {error && <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">{error}</div>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={loading} className="btn-primary flex-1">
              {loading ? 'Guardando...' : 'Registrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function EditarMovimientoModal({ movimiento, onClose }: { movimiento: Caja; onClose: () => void }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    fecha: movimiento.fecha,
    tipo: movimiento.tipo,
    medio_pago: movimiento.medio_pago,
    categoria: movimiento.categoria,
    descripcion: movimiento.descripcion ?? '',
    monto: String(movimiento.monto),
  })

  const categorias = form.tipo === 'INGRESO' ? CATEGORIAS_INGRESO : CATEGORIAS_EGRESO

  function handleTipoChange(tipo: 'INGRESO' | 'EGRESO') {
    setForm((prev) => ({ ...prev, tipo, categoria: '' }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.categoria) { setError('Seleccioná una categoría.'); return }
    if (!form.monto || parseFloat(form.monto) <= 0) { setError('El monto debe ser mayor a 0.'); return }

    setLoading(true)
    setError(null)
    const supabase = createClient()
    const { error: err } = await supabase.from('caja').update({
      fecha: form.fecha,
      tipo: form.tipo,
      medio_pago: form.medio_pago,
      categoria: form.categoria,
      descripcion: form.descripcion || null,
      monto: parseFloat(form.monto),
    }).eq('id', movimiento.id)

    if (err) { setError(err.message); setLoading(false); return }
    router.refresh()
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-content">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800">Editar movimiento</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Fecha</label>
              <input type="date" value={form.fecha}
                onChange={(e) => setForm((p) => ({ ...p, fecha: e.target.value }))}
                className="input" required />
            </div>
            <div>
              <label className="label">Tipo</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleTipoChange('INGRESO')}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.tipo === 'INGRESO' ? 'bg-green-600 text-white border-green-600' : 'bg-white text-slate-700 border-slate-300 hover:border-green-400'}`}>
                  INGRESO
                </button>
                <button type="button" onClick={() => handleTipoChange('EGRESO')}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.tipo === 'EGRESO' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300 hover:border-red-400'}`}>
                  EGRESO
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="label">Medio de pago</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setForm((p) => ({ ...p, medio_pago: 'EFECTIVO' }))}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.medio_pago === 'EFECTIVO' ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-700 border-slate-300 hover:border-slate-500'}`}>
                Efectivo
              </button>
              <button type="button" onClick={() => setForm((p) => ({ ...p, medio_pago: 'TRANSFERENCIA' }))}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${form.medio_pago === 'TRANSFERENCIA' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400'}`}>
                Transferencia
              </button>
            </div>
          </div>

          <div>
            <label className="label">Categoría</label>
            <select value={form.categoria} onChange={(e) => setForm((p) => ({ ...p, categoria: e.target.value }))}
              className="input" required>
              <option value="">Seleccioná una categoría</option>
              {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label className="label">Descripción (opcional)</label>
            <input type="text" value={form.descripcion}
              onChange={(e) => setForm((p) => ({ ...p, descripcion: e.target.value }))}
              className="input" placeholder="Detalle del movimiento..." />
          </div>

          <div>
            <label className="label">Monto ($)</label>
            <input type="number" min="0" step="0.01" value={form.monto}
              onChange={(e) => setForm((p) => ({ ...p, monto: e.target.value }))}
              className="input" placeholder="0" required />
          </div>

          {error && <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">{error}</div>}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={loading} className="btn-primary flex-1">
              {loading ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function CategoriaMultiSelect({ seleccionadas, onToggle, onLimpiar }: {
  seleccionadas: string[]
  onToggle: (c: string) => void
  onLimpiar: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function fuera(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        className={`input w-auto text-sm flex items-center gap-1.5 ${seleccionadas.length > 0 ? 'border-blue-400 text-blue-700' : ''}`}
      >
        Categoría {seleccionadas.length > 0 ? `(${seleccionadas.length})` : ''}
        <ChevronDown size={14} />
      </button>
      {abierto && (
        <div className="absolute z-20 mt-1 right-0 w-56 bg-white rounded-lg shadow-xl border border-slate-200 max-h-72 overflow-y-auto p-2">
          {seleccionadas.length > 0 && (
            <button onClick={onLimpiar} className="w-full text-left text-xs text-blue-600 hover:underline px-2 py-1 mb-1">
              Limpiar selección
            </button>
          )}
          {TODAS_CATEGORIAS_CAJA.map((c) => (
            <label key={c} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-50 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={seleccionadas.includes(c)} onChange={() => onToggle(c)} className="rounded border-slate-300" />
              {c}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export default function CajaClient({
  movimientos, movimientosTabla, resumenMensual, periodoLabel, periodoInicio, periodoFin,
  periodos, cantFuturas, esPersonalizado, rangoDesdeUltimoCierre, ultimoCierreFechaCierre, saldosCaja, filtros,
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const toast = useToast()
  const [modalOpen, setModalOpen] = useState(false)
  const [movimientoEditando, setMovimientoEditando] = useState<Caja | null>(null)
  const [filtroOrigen, setFiltroOrigen] = useState('todos')
  const [mostrarPersonalizado, setMostrarPersonalizado] = useState(esPersonalizado)
  const [inicioForm, setInicioForm] = useState(periodoInicio)
  const [finForm, setFinForm] = useState(periodoFin)
  const [qLocal, setQLocal] = useState(filtros.q)
  // El rango personalizado se guarda en este navegador para que aparezca
  // como una opción más en el desplegable (no se pierde al navegar a otra
  // página, ni hay que volver a tipear las fechas cada vez).
  const [periodoGuardado, setPeriodoGuardado] = useState<{ inicio: string; fin: string } | null>(null)

  useEffect(() => {
    try {
      const raw = localStorage.getItem('caja-periodo-personalizado')
      if (raw) setPeriodoGuardado(JSON.parse(raw))
    } catch {
      // localStorage no disponible (modo privado, etc.) — sin problema, no se guarda
    }
  }, [])

  function aplicarFiltrosURL(cambios: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [k, v] of Object.entries(cambios)) {
      if (v) params.set(k, v)
      else params.delete(k)
    }
    router.push(`/caja?${params.toString()}`)
  }

  function irARangoRapido(inicio: string | null, fin: string | null) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('periodo')
    if (inicio && fin) { params.set('inicio', inicio); params.set('fin', fin) }
    else { params.delete('inicio'); params.delete('fin') }
    router.push(`/caja?${params.toString()}`)
  }

  function toggleCategoria(c: string) {
    const activo = filtros.categorias.includes(c)
    const nuevas = activo ? filtros.categorias.filter((x) => x !== c) : [...filtros.categorias, c]
    aplicarFiltrosURL({ categorias: nuevas.length ? nuevas.join(',') : null })
  }

  function toggleMedio(m: string) {
    const activo = filtros.medios.includes(m)
    const nuevas = activo ? filtros.medios.filter((x) => x !== m) : [...filtros.medios, m]
    aplicarFiltrosURL({ medios: nuevas.length ? nuevas.join(',') : null })
  }

  // Búsqueda de texto con debounce: espera 400ms sin tipear antes de pegarle
  // a la URL (y por lo tanto al servidor), para no disparar una consulta
  // por cada letra.
  useEffect(() => {
    const t = setTimeout(() => {
      if (qLocal !== filtros.q) aplicarFiltrosURL({ q: qLocal || null })
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qLocal])

  const cantidadFiltrosActivos =
    (filtros.tipo !== 'todos' ? 1 : 0) +
    (filtros.categorias.length > 0 ? 1 : 0) +
    (filtros.medios.length > 0 ? 1 : 0) +
    (filtros.q ? 1 : 0)

  function limpiarFiltros() {
    setQLocal('')
    aplicarFiltrosURL({ tipo: null, categorias: null, medios: null, q: null })
  }

  function aplicarPersonalizado(e: React.FormEvent) {
    e.preventDefault()
    try {
      localStorage.setItem('caja-periodo-personalizado', JSON.stringify({ inicio: inicioForm, fin: finForm }))
    } catch {
      // sin problema si no se puede guardar, igual se navega a la vista
    }
    setPeriodoGuardado({ inicio: inicioForm, fin: finForm })
    router.push(`/caja?inicio=${inicioForm}&fin=${finForm}`)
  }

  function olvidarPersonalizado() {
    try { localStorage.removeItem('caja-periodo-personalizado') } catch { /* nada que hacer */ }
    setPeriodoGuardado(null)
  }

  async function handleEliminar(id: string) {
    if (!confirm('¿Eliminár este movimiento?')) return
    const supabase = createClient()
    const { error } = await supabase.from('caja').delete().eq('id', id)
    if (error) { toast(error.message, 'error'); return }
    toast('✓ Movimiento eliminado')
    router.refresh()
  }

  // KPIs del período seleccionado (siempre sobre el período completo, sin
  // los filtros avanzados de la tabla — esos solo afectan el listado).
  const totalIngresos = movimientos.filter((m) => m.tipo === 'INGRESO').reduce((s, m) => s + m.monto, 0)
  const ingresosPuesto = movimientos.filter((m) => m.tipo === 'INGRESO' && m.origen === 'puesto').reduce((s, m) => s + m.monto, 0)
  const totalEgresos  = movimientos.filter((m) => m.tipo === 'EGRESO').reduce((s, m) => s + m.monto, 0)
  const saldoMes = totalIngresos - totalEgresos

  const ingresosEfectivo = movimientos.filter((m) => m.tipo === 'INGRESO' && m.medio_pago === 'EFECTIVO').reduce((s, m) => s + m.monto, 0)
  const egresosEfectivo  = movimientos.filter((m) => m.tipo === 'EGRESO'  && m.medio_pago === 'EFECTIVO').reduce((s, m) => s + m.monto, 0)

  const ingresosTransf = movimientos.filter((m) => m.tipo === 'INGRESO' && m.medio_pago === 'TRANSFERENCIA').reduce((s, m) => s + m.monto, 0)
  const egresosTransf  = movimientos.filter((m) => m.tipo === 'EGRESO'  && m.medio_pago === 'TRANSFERENCIA').reduce((s, m) => s + m.monto, 0)

  // Ojo: estos dos NO son "ingresos del período - egresos del período" (eso
  // daría un número distinto y chico recién empezado el período, que es
  // justo lo que generaba la confusión) — son el saldo real total a hoy,
  // la misma fuente que usa el Dashboard y la columna "Saldo Efvo./Banco"
  // de la tabla de abajo.
  const saldoEfectivo = saldosCaja.saldo_efectivo
  const saldoTransf = saldosCaja.saldo_banco

  const egresosPorCategoria = useMemo(() => {
    const mapa = new Map<string, number>()
    movimientos.filter((m) => m.tipo === 'EGRESO').forEach((m) => {
      mapa.set(m.categoria, (mapa.get(m.categoria) ?? 0) + m.monto)
    })
    return Array.from(mapa.entries()).sort(([, a], [, b]) => b - a).map(([categoria, monto]) => ({ categoria, monto }))
  }, [movimientos])

  const graficoMensual = useMemo(() => {
    return periodos.map(({ inicio, fin, label }) => {
      const ingresos = resumenMensual.filter((m) => m.tipo === 'INGRESO' && m.fecha >= inicio && m.fecha <= fin).reduce((s, m) => s + m.monto, 0)
      const egresos  = resumenMensual.filter((m) => m.tipo === 'EGRESO'  && m.fecha >= inicio && m.fecha <= fin).reduce((s, m) => s + m.monto, 0)
      return { mes: label, ingresos, egresos, inicio }
    })
  }, [resumenMensual, periodos])

  // Listado filtrado: tipo/categoría/medio/búsqueda ya vienen aplicados
  // desde el servidor (URL); acá solo queda el filtro de origen, que es
  // local a esta pantalla.
  const filasTabla = movimientosTabla.filter((m) => filtroOrigen === 'todos' || m.origen === filtroOrigen)

  const totalIngresosFiltrado = filasTabla.filter((m) => m.tipo === 'INGRESO').reduce((s, m) => s + m.monto, 0)
  const totalEgresosFiltrado = filasTabla.filter((m) => m.tipo === 'EGRESO').reduce((s, m) => s + m.monto, 0)
  const saldoFiltrado = totalIngresosFiltrado - totalEgresosFiltrado

  function handleExportar() {
    exportarCajaCSV(filasTabla, `caja_${periodoInicio}_a_${periodoFin}.csv`)
  }

  // El saldo acumulado solo tiene sentido mostrarlo desde el último cierre
  // semanal en adelante: antes de reconciliar, ese acumulado podía arrastrar
  // años de cargas manuales sin verificar (resets de saldo, etc.) y mostrar
  // un número gigante ahí es más confuso que útil. Una vez que se hizo un
  // cierre, todo lo anterior a ese momento se oculta (el "—" no significa
  // que no había plata, significa que ese número no está reconciliado).
  function saldoReconciliado(m: CajaConSaldoAcumulado) {
    return !ultimoCierreFechaCierre || new Date(m.created_at) >= new Date(ultimoCierreFechaCierre)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Caja</h1>
          <p className="hidden lg:block text-sm text-slate-500 mt-0.5">Período {periodoLabel}</p>
        </div>
        <div className="hidden lg:flex items-center gap-2">
          <Link href="/caja/cierre-semanal" className="btn-secondary flex items-center gap-2">
            <ClipboardCheck size={18} />
            Cierre semanal
          </Link>
          <select
            value={
              periodoGuardado && esPersonalizado && periodoInicio === periodoGuardado.inicio && periodoFin === periodoGuardado.fin
                ? 'guardado'
                : periodoInicio
            }
            onChange={(e) => {
              setMostrarPersonalizado(false)
              if (e.target.value === 'guardado' && periodoGuardado) {
                router.push(`/caja?inicio=${periodoGuardado.inicio}&fin=${periodoGuardado.fin}`)
              } else {
                router.push(`/caja?periodo=${e.target.value}`)
              }
            }}
            className="input w-auto text-sm"
          >
            {periodoGuardado && (
              <option value="guardado">📌 {formatearFecha(periodoGuardado.inicio)} – {formatearFecha(periodoGuardado.fin)}</option>
            )}
            {[...periodos].reverse().map((p) => (
              <option key={p.inicio} value={p.inicio}>{p.label}</option>
            ))}
          </select>
          <button
            onClick={() => setMostrarPersonalizado((v) => !v)}
            className={`text-sm font-medium px-3 py-1.5 rounded-lg transition-colors ${
              mostrarPersonalizado ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Personalizado
          </button>
          {periodoGuardado && (
            <button onClick={olvidarPersonalizado} className="text-xs text-slate-400 hover:text-red-600 transition-colors">
              Olvidar guardado
            </button>
          )}
          <button onClick={() => setModalOpen(true)} className="btn-primary flex items-center gap-2">
            <Plus size={18} />
            Nuevo movimiento
          </button>
        </div>
      </div>

      {/* ── Vista mobile/tablet (<1024px) ── */}
      <CajaMobileView
        movimientos={movimientos}
        movimientosTabla={movimientosTabla}
        periodoLabel={periodoLabel}
        periodoInicio={periodoInicio}
        periodoFin={periodoFin}
        periodos={periodos}
        totalIngresos={totalIngresos}
        totalEgresos={totalEgresos}
        saldoMes={saldoMes}
        saldoEfectivo={saldoEfectivo}
        saldoTransf={saldoTransf}
        cantFuturas={cantFuturas}
        rangoDesdeUltimoCierre={rangoDesdeUltimoCierre}
        ultimoCierreFechaCierre={ultimoCierreFechaCierre}
        filtros={filtros}
      />

      {/* ── Vista desktop (≥1024px): igual que antes ── */}
      <div className="hidden lg:block space-y-6">

      {/* Rango personalizado: para meses donde el cierre no cayó justo el día 5 */}
      {mostrarPersonalizado && (
        <form onSubmit={aplicarPersonalizado} className="card p-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Desde</label>
            <input type="date" value={inicioForm} onChange={(e) => setInicioForm(e.target.value)} className="input" required />
          </div>
          <div>
            <label className="label">Hasta</label>
            <input type="date" value={finForm} onChange={(e) => setFinForm(e.target.value)} className="input" required />
          </div>
          <button type="submit" className="btn-primary">Aplicar</button>
        </form>
      )}

      {/* Botones rápidos de rango de fecha */}
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={() => irARangoRapido(null, null)} className="text-xs font-medium px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200">
          Período actual
        </button>
        <button onClick={() => irARangoRapido(hoyISO(), hoyISO())} className="text-xs font-medium px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200">
          Hoy
        </button>
        <button onClick={() => irARangoRapido(sumarDias(hoyISO(), -6), hoyISO())} className="text-xs font-medium px-3 py-1.5 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200">
          Últimos 7 días
        </button>
        {rangoDesdeUltimoCierre && (
          <button onClick={() => irARangoRapido(rangoDesdeUltimoCierre.inicio, rangoDesdeUltimoCierre.fin)} className="text-xs font-medium px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100">
            Desde el último cierre
          </button>
        )}
      </div>

      {/* Alerta movimientos futuros */}
      {cantFuturas > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="text-amber-500 shrink-0" size={18} />
          <p className="text-sm text-amber-800">
            Hay <strong>{cantFuturas} movimiento{cantFuturas > 1 ? 's' : ''}</strong> con fecha futura registrados en Caja.
            Revisá la tabla de movimientos para identificarlos y corregirlos.
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-4">
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp size={16} className="text-green-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ingresos del período</p>
            </div>
            <p className="text-2xl font-bold text-green-800">{formatearPeso(totalIngresos)}</p>
            {ingresosPuesto > 0 && (
              <p className="text-xs text-slate-500 mt-1">Del puesto: <span className="font-semibold text-green-700">{formatearPeso(ingresosPuesto)}</span></p>
            )}
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingDown size={16} className="text-red-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Egresos del período</p>
            </div>
            <p className="text-2xl font-bold text-red-800">{formatearPeso(totalEgresos)}</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-1">
              <Wallet size={16} className="text-blue-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Saldo del período</p>
            </div>
            <p className={`text-2xl font-bold ${saldoMes >= 0 ? 'text-green-800' : 'text-red-800'}`}>
              {formatearPeso(saldoMes)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="card p-4 border-l-4 border-l-slate-400">
            <div className="flex items-center gap-2 mb-1">
              <Wallet size={16} className="text-slate-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ingresos — Efectivo (período)</p>
            </div>
            <p className="text-xl font-bold text-green-700">{formatearPeso(ingresosEfectivo)}</p>
          </div>
          <div className="card p-4 border-l-4 border-l-slate-400">
            <div className="flex items-center gap-2 mb-1">
              <Wallet size={16} className="text-slate-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Egresos — Efectivo (período)</p>
            </div>
            <p className="text-xl font-bold text-red-700">{formatearPeso(egresosEfectivo)}</p>
          </div>
          <div className="card p-4 border-l-4 border-l-slate-400">
            <div className="flex items-center gap-2 mb-1">
              <Wallet size={16} className="text-slate-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Saldo real — Efectivo</p>
            </div>
            <p className={`text-xl font-bold ${saldoEfectivo >= 0 ? 'text-green-700' : 'text-red-700'}`}>
              {formatearPeso(saldoEfectivo)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Plata real a hoy, no solo del período</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="card p-4 border-l-4 border-l-blue-400">
            <div className="flex items-center gap-2 mb-1">
              <ArrowLeftRight size={16} className="text-blue-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Ingresos — Transf. (período)</p>
            </div>
            <p className="text-xl font-bold text-green-700">{formatearPeso(ingresosTransf)}</p>
          </div>
          <div className="card p-4 border-l-4 border-l-blue-400">
            <div className="flex items-center gap-2 mb-1">
              <ArrowLeftRight size={16} className="text-blue-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Egresos — Transf. (período)</p>
            </div>
            <p className="text-xl font-bold text-red-700">{formatearPeso(egresosTransf)}</p>
          </div>
          <div className="card p-4 border-l-4 border-l-blue-400">
            <div className="flex items-center gap-2 mb-1">
              <ArrowLeftRight size={16} className="text-blue-500" />
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Saldo real — Transf.</p>
            </div>
            <p className={`text-xl font-bold ${saldoTransf >= 0 ? 'text-green-700' : 'text-red-700'}`}>
              {formatearPeso(saldoTransf)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Plata real a hoy, no solo del período</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gráfico — período seleccionado destacado */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Flujo de caja — últimos 6 períodos</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={graficoMensual} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="mes" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value: number) => [formatearPeso(value)]}
                labelStyle={{ fontWeight: 600 }}
              />
              <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="ingresos" name="Ingresos" radius={[4, 4, 0, 0]}>
                {graficoMensual.map((entry, i) => (
                  <Cell key={`ing-${i}`} fill={entry.inicio === periodoInicio ? '#16a34a' : '#86efac'} />
                ))}
              </Bar>
              <Bar dataKey="egresos" name="Egresos" radius={[4, 4, 0, 0]}>
                {graficoMensual.map((entry, i) => (
                  <Cell key={`eg-${i}`} fill={entry.inicio === periodoInicio ? '#dc2626' : '#fca5a5'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Egresos por categoría */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Egresos por categoría (período)</h3>
          <div className="space-y-3">
            {egresosPorCategoria.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">Sin egresos en el período</p>
            ) : (
              egresosPorCategoria.map(({ categoria, monto }) => {
                const pct = totalEgresos > 0 ? (monto / totalEgresos) * 100 : 0
                return (
                  <div key={categoria}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-slate-600">{categoria}</span>
                      <span className="font-semibold text-slate-800">{formatearPeso(monto)}</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-red-400 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>

      {/* Tabla de movimientos */}
      <div className="card overflow-hidden">
        <div className="p-5 border-b border-slate-100 space-y-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="font-semibold text-slate-800 mr-auto flex items-center gap-2">
              <SlidersHorizontal size={16} className="text-slate-400" />
              Movimientos del período
              {cantidadFiltrosActivos > 0 && (
                <span className="text-xs font-medium bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
                  {cantidadFiltrosActivos} filtro{cantidadFiltrosActivos > 1 ? 's' : ''}
                </span>
              )}
            </h3>
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={qLocal}
                onChange={(e) => setQLocal(e.target.value)}
                placeholder="Buscar categoría o descripción..."
                className="input pl-8 w-56 text-sm"
              />
            </div>
            <select
              value={filtros.tipo}
              onChange={(e) => aplicarFiltrosURL({ tipo: e.target.value === 'todos' ? null : e.target.value })}
              className="input w-auto text-sm"
            >
              <option value="todos">Todos</option>
              <option value="INGRESO">Solo ingresos</option>
              <option value="EGRESO">Solo egresos</option>
            </select>
            <CategoriaMultiSelect
              seleccionadas={filtros.categorias}
              onToggle={toggleCategoria}
              onLimpiar={() => aplicarFiltrosURL({ categorias: null })}
            />
            <div className="flex gap-1">
              {(['EFECTIVO', 'TRANSFERENCIA'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => toggleMedio(m)}
                  className={`text-sm font-medium px-3 py-1.5 rounded-lg transition-colors ${
                    filtros.medios.includes(m) ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {m === 'TRANSFERENCIA' ? 'Transf.' : 'Efectivo'}
                </button>
              ))}
            </div>
            <select
              value={filtroOrigen}
              onChange={(e) => setFiltroOrigen(e.target.value)}
              className="input w-auto text-sm"
            >
              <option value="todos">Todos los orígenes</option>
              <option value="granja">Granja</option>
              <option value="puesto">Puesto</option>
            </select>
            {cantidadFiltrosActivos > 0 && (
              <button onClick={limpiarFiltros} className="text-xs text-slate-400 hover:text-red-600">
                Limpiar filtros
              </button>
            )}
            <button onClick={handleExportar} className="btn-secondary flex items-center gap-1.5 text-sm">
              <Download size={15} />
              Exportar
            </button>
          </div>

          {cantidadFiltrosActivos > 0 && (
            <div className="flex items-center gap-4 text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
              <span>Resultado filtrado:</span>
              <span className="text-green-700 font-semibold">+ {formatearPeso(totalIngresosFiltrado)}</span>
              <span className="text-red-700 font-semibold">- {formatearPeso(totalEgresosFiltrado)}</span>
              <span className={`font-semibold ${saldoFiltrado >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                = {formatearPeso(saldoFiltrado)}
              </span>
              <span className="text-slate-400">({filasTabla.length} movimiento{filasTabla.length !== 1 ? 's' : ''})</span>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                <th className="table-th">Fecha</th>
                <th className="table-th">Tipo</th>
                <th className="table-th">Medio</th>
                <th className="table-th">Origen</th>
                <th className="table-th">Categoría</th>
                <th className="table-th">Descripción</th>
                <th className="table-th text-right">Monto</th>
                <th className="table-th text-right">Saldo Efvo.</th>
                <th className="table-th text-right">Saldo Banco</th>
                <th className="table-th"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filasTabla.length === 0 ? (
                <tr>
                  <td colSpan={10} className="table-td text-center text-slate-400 py-8">Sin movimientos</td>
                </tr>
              ) : (
                filasTabla.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="table-td">{formatearFecha(m.fecha)}</td>
                    <td className="table-td">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${m.tipo === 'INGRESO' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {m.tipo}
                      </span>
                    </td>
                    <td className="table-td">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${m.medio_pago === 'TRANSFERENCIA' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}`}>
                        {m.medio_pago === 'TRANSFERENCIA' ? 'Transf.' : 'Efectivo'}
                      </span>
                    </td>
                    <td className="table-td">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${m.origen === 'puesto' ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'}`}>
                        {m.origen === 'puesto' ? 'Puesto' : 'Granja'}
                      </span>
                    </td>
                    <td className="table-td">{m.categoria}</td>
                    <td className="table-td text-slate-500">{m.descripcion ?? '—'}</td>
                    <td className={`table-td text-right font-semibold ${m.tipo === 'INGRESO' ? 'text-green-700' : 'text-red-700'}`}>
                      {m.tipo === 'INGRESO' ? '+' : '-'} {formatearPeso(m.monto)}
                    </td>
                    <td className={`table-td text-right ${m.medio_pago === 'EFECTIVO' ? 'font-bold text-slate-800' : 'text-slate-400'}`}>
                      {saldoReconciliado(m) ? formatearPeso(m.saldo_acum_efectivo) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className={`table-td text-right ${m.medio_pago === 'TRANSFERENCIA' ? 'font-bold text-slate-800' : 'text-slate-400'}`}>
                      {saldoReconciliado(m) ? formatearPeso(m.saldo_acum_banco) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="table-td">
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          onClick={() => setMovimientoEditando(m)}
                          disabled={!!m.cierre_semanal_id}
                          title={m.cierre_semanal_id ? 'Pertenece a un cierre semanal cerrado' : 'Editar'}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => handleEliminar(m.id)}
                          disabled={!!m.cierre_semanal_id}
                          title={m.cierre_semanal_id ? 'Pertenece a un cierre semanal cerrado' : 'Eliminar'}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      </div>

      {modalOpen && <NuevoMovimientoModal onClose={() => setModalOpen(false)} />}
      {movimientoEditando && (
        <EditarMovimientoModal movimiento={movimientoEditando} onClose={() => setMovimientoEditando(null)} />
      )}
    </div>
  )
}
