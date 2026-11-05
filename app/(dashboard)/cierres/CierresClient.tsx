'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { formatearPeso, formatearFecha, nombreMes } from '@/lib/utils'
import { confirmarCierre } from '@/lib/cierres/crear-cierre'
import { Archive, Download, Eye, Lock, AlertTriangle, Loader2, CheckCircle2, XCircle, ChevronRight } from 'lucide-react'

type CierreFila = {
  id: string
  anio: number
  mes: number
  fecha_inicio: string
  fecha_fin: string
  fecha_cierre: string
  total_ventas: number
  total_egresos_caja: number
  ganancia_neta: number
  pdf_path: string | null
  anulado_en: string | null
}

type ProximoPeriodo = { inicio: string; fin: string; label: string; anio: number; mes: number }
type ResumenProximo = {
  totalVentas: number
  totalEgresosCaja: number
  gananciaNeta: number
  totalHuevos: number
  hayFechasFuturas: boolean
}

type Props = {
  cierres: CierreFila[]
  proximoPeriodo: ProximoPeriodo
  resumenProximo: ResumenProximo
  periodoAunNoTermino: boolean
  yaExisteProximo: boolean
}

function CerrarPeriodoModal({
  proximoPeriodo, resumenProximo, periodoAunNoTermino, onClose,
}: {
  proximoPeriodo: ProximoPeriodo
  resumenProximo: ResumenProximo
  periodoAunNoTermino: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const [observaciones, setObservaciones] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paso, setPaso] = useState<'revisar' | 'confirmar'>('revisar')

  async function handleConfirmar() {
    setConfirmando(true)
    setError(null)
    const resultado = await confirmarCierre({
      fechaInicio: proximoPeriodo.inicio,
      fechaFin: proximoPeriodo.fin,
      anio: proximoPeriodo.anio,
      mes: proximoPeriodo.mes,
      observaciones,
      notasVentas: '',
      notasGastos: '',
      notasProduccion: '',
    })

    if ('error' in resultado) {
      setError(resultado.error)
      setConfirmando(false)
      return
    }

    router.push(`/cierres/${resultado.id}`)
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && !confirmando && onClose()}>
      <div className="modal-content max-w-md">
        <div className="p-6 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-800">Cerrar {nombreMes(proximoPeriodo.mes)} {proximoPeriodo.anio}</h2>
          <p className="text-sm text-slate-500 mt-0.5">{formatearFecha(proximoPeriodo.inicio)} – {formatearFecha(proximoPeriodo.fin)}</p>
        </div>

        <div className="p-6 space-y-4">
          {paso === 'revisar' && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-[11px] text-slate-400 uppercase">Ventas</p>
                  <p className="font-bold text-slate-800 text-sm">{formatearPeso(resumenProximo.totalVentas)}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-[11px] text-slate-400 uppercase">Gastos</p>
                  <p className="font-bold text-slate-800 text-sm">{formatearPeso(resumenProximo.totalEgresosCaja)}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3 text-center">
                  <p className="text-[11px] text-slate-400 uppercase">Ganancia</p>
                  <p className={`font-bold text-sm ${resumenProximo.gananciaNeta < 0 ? 'text-red-700' : 'text-green-700'}`}>
                    {formatearPeso(resumenProximo.gananciaNeta)}
                  </p>
                </div>
              </div>

              {periodoAunNoTermino && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  Este período todavía no terminó (termina el {formatearFecha(proximoPeriodo.fin)}). Podés cerrarlo igual si estás seguro.
                </p>
              )}
              {resumenProximo.hayFechasFuturas && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  Hay registros con fecha futura dentro de este rango. Revisalos antes de cerrar si no son correctos.
                </p>
              )}

              <div>
                <label className="label">Observaciones (opcional)</label>
                <textarea
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  className="input"
                  rows={2}
                  placeholder="Algo para recordar de este mes..."
                />
              </div>

              <p className="text-xs text-slate-400">
                Al cerrar, los registros de este período quedan bloqueados (no se pueden editar ni borrar, aunque sí
                se puede seguir cobrando/pagando deudas pendientes). Se puede deshacer después si hace falta.
              </p>
            </>
          )}

          {paso === 'confirmar' && (
            <div className="text-center py-2">
              <Lock className="mx-auto text-slate-400 mb-3" size={32} />
              <p className="text-sm text-slate-600">
                ¿Confirmás cerrar <strong>{nombreMes(proximoPeriodo.mes)} {proximoPeriodo.anio}</strong>?
              </p>
              <p className="text-xs text-slate-400 mt-1">Esta acción se puede deshacer después desde el detalle del cierre.</p>
            </div>
          )}

          {error && <p className="text-sm text-red-700 flex items-center gap-1.5"><AlertTriangle size={14} /> {error}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} disabled={confirmando} className="btn-secondary flex-1">Cancelar</button>
            {paso === 'revisar' ? (
              <button onClick={() => setPaso('confirmar')} className="btn-primary flex-1 flex items-center justify-center gap-1.5">
                Cerrar período <ChevronRight size={16} />
              </button>
            ) : (
              <button onClick={handleConfirmar} disabled={confirmando} className="btn-primary flex-1 flex items-center justify-center gap-2">
                {confirmando && <Loader2 size={14} className="animate-spin" />}
                {confirmando ? 'Cerrando…' : 'Confirmar'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function CierresClient({ cierres, proximoPeriodo, resumenProximo, periodoAunNoTermino, yaExisteProximo }: Props) {
  const [modalAbierto, setModalAbierto] = useState(false)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Cierres de Mes</h1>
        <p className="text-sm text-slate-500 mt-0.5">Historial de meses cerrados</p>
      </div>

      {/* Período a cerrar: la acción principal de la pantalla */}
      {yaExisteProximo ? (
        <div className="card p-5 flex items-center gap-3 bg-amber-50 border-amber-200">
          <AlertTriangle className="text-amber-500 shrink-0" size={20} />
          <p className="text-sm text-amber-800">
            Ya existe un cierre para {nombreMes(proximoPeriodo.mes)} {proximoPeriodo.anio}. Revisá el historial de abajo
            o usá el <Link href="/cierres/nuevo" className="underline font-medium">cierre personalizado</Link> si necesitás otro rango.
          </p>
        </div>
      ) : (
        <div className="card p-6 flex items-center justify-between flex-wrap gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Período a cerrar</p>
            <p className="text-xl font-bold text-slate-800 mt-0.5">{nombreMes(proximoPeriodo.mes)} {proximoPeriodo.anio}</p>
            <p className="text-sm text-slate-500">{formatearFecha(proximoPeriodo.inicio)} – {formatearFecha(proximoPeriodo.fin)}</p>
          </div>
          <button onClick={() => setModalAbierto(true)} className="btn-primary flex items-center gap-2 text-base px-5 py-3">
            <Archive size={18} /> Cerrar período
          </button>
        </div>
      )}

      {cierres.length === 0 ? (
        <div className="card p-10 text-center">
          <Archive className="mx-auto text-slate-300 mb-3" size={40} />
          <p className="text-lg font-semibold text-slate-700 mb-2">Todavía no hay ningún mes cerrado</p>
          <p className="text-sm text-slate-500">
            Cuando cierres un período, va a quedar guardado acá con su PDF para consulta futura.
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50">
                  <th className="table-th">Período</th>
                  <th className="table-th">Cerrado el</th>
                  <th className="table-th text-right">Ventas</th>
                  <th className="table-th text-right">Gastos</th>
                  <th className="table-th text-right">Ganancia neta</th>
                  <th className="table-th text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {cierres.map((c) => (
                  <tr key={c.id} className={`hover:bg-slate-50 ${c.anulado_en ? 'opacity-50' : ''}`}>
                    <td className="table-td">
                      <p className="font-semibold text-slate-800 flex items-center gap-2">
                        {c.anulado_en ? <XCircle size={14} className="text-red-400" /> : <CheckCircle2 size={14} className="text-green-500" />}
                        {nombreMes(c.mes)} {c.anio}
                        {c.anulado_en && <span className="text-xs font-normal text-red-500">(anulado)</span>}
                      </p>
                      <p className="text-xs text-slate-400">{formatearFecha(c.fecha_inicio)} – {formatearFecha(c.fecha_fin)}</p>
                    </td>
                    <td className="table-td text-slate-600">{formatearFecha(c.fecha_cierre)}</td>
                    <td className="table-td text-right font-medium">{formatearPeso(c.total_ventas)}</td>
                    <td className="table-td text-right font-medium">{formatearPeso(c.total_egresos_caja)}</td>
                    <td className={`table-td text-right font-bold ${c.ganancia_neta < 0 ? 'text-red-700' : 'text-green-700'}`}>
                      {formatearPeso(c.ganancia_neta)}
                    </td>
                    <td className="table-td text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link href={`/cierres/${c.id}`} className="btn-secondary flex items-center gap-1.5 text-xs px-2.5 py-1.5">
                          <Eye size={14} /> Ver detalle
                        </Link>
                        {c.pdf_path && (
                          <a
                            href={`/cierres/${c.id}/pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-secondary flex items-center gap-1.5 text-xs px-2.5 py-1.5"
                          >
                            <Download size={14} /> PDF
                          </a>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-400 text-center">
        ¿Necesitás cerrar un rango de fechas distinto al sugerido? <Link href="/cierres/nuevo" className="underline hover:text-slate-600">Cierre personalizado</Link>
      </p>

      {modalAbierto && (
        <CerrarPeriodoModal
          proximoPeriodo={proximoPeriodo}
          resumenProximo={resumenProximo}
          periodoAunNoTermino={periodoAunNoTermino}
          onClose={() => setModalAbierto(false)}
        />
      )}
    </div>
  )
}
