'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { CierreSemanal } from '@/types'
import { formatearFecha, formatearPeso, diasEntre } from '@/lib/utils'
import { useToast } from '@/components/ui/ToastProvider'
import NumericInput from '@/components/ui/NumericInput'
import BottomSheet from '@/components/ui/BottomSheet'
import {
  ArrowLeft, ClipboardCheck, ChevronRight, ChevronLeft, Banknote, ArrowLeftRight,
  CheckCircle2, XCircle, AlertTriangle, Undo2, Lock,
} from 'lucide-react'

type Props = {
  cierres: CierreSemanal[]
  ultimoVigenteId: string | null
  sugerenciaDesde: string | null
  hoy: string
  movimientosPendientes: number
}

function Diferencia({ valor }: { valor: number }) {
  if (Math.abs(valor) < 0.01) {
    return <span className="text-slate-400 text-sm">Sin diferencia</span>
  }
  return (
    <span className={`text-sm font-semibold ${valor > 0 ? 'text-green-700' : 'text-red-700'}`}>
      {valor > 0 ? '+' : ''}{formatearPeso(valor)}
    </span>
  )
}

// ============================================================
// Wizard: Hacer cierre semanal (6 pasos)
// ============================================================
function HacerCierreModal({ sugerenciaDesde, hoy, onClose }: {
  sugerenciaDesde: string | null
  hoy: string
  onClose: () => void
}) {
  const router = useRouter()
  const toast = useToast()
  const [paso, setPaso] = useState(1)
  const [fechaDesde, setFechaDesde] = useState(sugerenciaDesde ?? hoy)
  const [fechaHasta, setFechaHasta] = useState(hoy)
  const [cargandoSaldo, setCargandoSaldo] = useState(false)
  const [saldoSistemaEfectivo, setSaldoSistemaEfectivo] = useState(0)
  const [saldoSistemaBanco, setSaldoSistemaBanco] = useState(0)
  const [contadoEfectivo, setContadoEfectivo] = useState('')
  const [confirmadoBanco, setConfirmadoBanco] = useState('')
  const [notas, setNotas] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function calcularSaldoSistema() {
    setCargandoSaldo(true)
    const supabase = createClient()
    const { data, error } = await supabase.from('caja').select('tipo, medio_pago, monto').lte('fecha', fechaHasta)
    setCargandoSaldo(false)
    if (error) { toast(error.message, 'error'); return }
    let efectivo = 0
    let banco = 0
    for (const m of data ?? []) {
      const signo = m.tipo === 'INGRESO' ? 1 : -1
      if (m.medio_pago === 'EFECTIVO') efectivo += signo * m.monto
      else banco += signo * m.monto
    }
    setSaldoSistemaEfectivo(efectivo)
    setSaldoSistemaBanco(banco)
    setContadoEfectivo(String(efectivo))
    setConfirmadoBanco(String(banco))
  }

  function irA(siguiente: number) {
    if (siguiente === 2) calcularSaldoSistema()
    setPaso(siguiente)
  }

  const diferenciaEfectivo = (parseFloat(contadoEfectivo) || 0) - saldoSistemaEfectivo
  const diferenciaBanco = (parseFloat(confirmadoBanco) || 0) - saldoSistemaBanco

  async function confirmar() {
    if (fechaHasta < fechaDesde) { toast('La fecha hasta no puede ser anterior a la fecha desde.', 'error'); return }
    setGuardando(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.rpc('crear_cierre_semanal', {
      p_fecha_desde: fechaDesde,
      p_fecha_hasta: fechaHasta,
      p_saldo_contado_efectivo: parseFloat(contadoEfectivo) || 0,
      p_saldo_confirmado_banco: parseFloat(confirmadoBanco) || 0,
      p_cerrado_por: user?.id ?? null,
      p_notas: notas || null,
    })
    setGuardando(false)
    if (error) { toast(error.message, 'error'); return }
    toast('✓ Cierre semanal registrado')
    onClose()
    router.refresh()
  }

  const totalPasos = 6

  return (
    <BottomSheet abierto onClose={onClose} titulo={`Cierre semanal — paso ${paso} de ${totalPasos}`}>
      <div className="space-y-5">
        {/* Barra de progreso */}
        <div className="flex gap-1">
          {Array.from({ length: totalPasos }).map((_, i) => (
            <div key={i} className={`flex-1 h-1.5 rounded-full ${i + 1 <= paso ? 'bg-blue-600' : 'bg-slate-100'}`} />
          ))}
        </div>

        {paso === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Elegí el rango de fechas que vas a cerrar.</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Desde</label>
                <input type="date" value={fechaDesde} onChange={(e) => setFechaDesde(e.target.value)} className="input" />
              </div>
              <div>
                <label className="label">Hasta</label>
                <input type="date" value={fechaHasta} onChange={(e) => setFechaHasta(e.target.value)} className="input" />
              </div>
            </div>
          </div>
        )}

        {paso === 2 && (
          <div className="space-y-4 text-center">
            <Banknote className="mx-auto text-slate-400" size={32} />
            <p className="text-sm text-slate-600">Según el sistema, hoy debería haber en <strong>efectivo</strong>:</p>
            {cargandoSaldo ? (
              <p className="text-slate-400">Calculando...</p>
            ) : (
              <p className="text-3xl font-bold text-slate-800">{formatearPeso(saldoSistemaEfectivo)}</p>
            )}
            <p className="text-xs text-slate-400">Acumulado hasta el {formatearFecha(fechaHasta)}</p>
          </div>
        )}

        {paso === 3 && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Contá el efectivo físico que hay realmente y escribí el total.</p>
            <NumericInput decimal value={contadoEfectivo} onChange={setContadoEfectivo} autoFocus />
            <div className="bg-slate-50 rounded-lg px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-slate-500">Diferencia vs. sistema</span>
              <Diferencia valor={diferenciaEfectivo} />
            </div>
          </div>
        )}

        {paso === 4 && (
          <div className="space-y-4 text-center">
            <ArrowLeftRight className="mx-auto text-slate-400" size={32} />
            <p className="text-sm text-slate-600">Según el sistema, debería haber en <strong>banco</strong>:</p>
            <p className="text-3xl font-bold text-slate-800">{formatearPeso(saldoSistemaBanco)}</p>
            <p className="text-xs text-slate-400">Acumulado hasta el {formatearFecha(fechaHasta)}</p>
          </div>
        )}

        {paso === 5 && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Confirmá el saldo según el resumen/app del banco.</p>
            <NumericInput decimal value={confirmadoBanco} onChange={setConfirmadoBanco} autoFocus />
            <div className="bg-slate-50 rounded-lg px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-slate-500">Diferencia vs. sistema</span>
              <Diferencia valor={diferenciaBanco} />
            </div>
          </div>
        )}

        {paso === 6 && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-slate-700">Resumen del cierre</p>
            <div className="space-y-2">
              <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
                <span className="text-sm text-slate-600 flex items-center gap-1.5"><Banknote size={14} /> Efectivo</span>
                <Diferencia valor={diferenciaEfectivo} />
              </div>
              <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
                <span className="text-sm text-slate-600 flex items-center gap-1.5"><ArrowLeftRight size={14} /> Banco</span>
                <Diferencia valor={diferenciaBanco} />
              </div>
            </div>
            {(Math.abs(diferenciaEfectivo) >= 0.01 || Math.abs(diferenciaBanco) >= 0.01) && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                Se va a crear un movimiento de ajuste en Caja por cada diferencia, para que el sistema quede igual a lo real.
              </p>
            )}
            <div>
              <label className="label">Notas (opcional)</label>
              <textarea value={notas} onChange={(e) => setNotas(e.target.value)} className="input" rows={2} placeholder="Observaciones de este cierre..." />
            </div>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          {paso > 1 && (
            <button onClick={() => setPaso((p) => p - 1)} className="btn-secondary flex items-center gap-1.5">
              <ChevronLeft size={16} /> Atrás
            </button>
          )}
          {paso < totalPasos ? (
            <button onClick={() => irA(paso + 1)} className="btn-primary flex-1 flex items-center justify-center gap-1.5">
              Siguiente <ChevronRight size={16} />
            </button>
          ) : (
            <button onClick={confirmar} disabled={guardando} className="btn-primary flex-1 disabled:opacity-60">
              {guardando ? 'Confirmando...' : 'Confirmar cierre'}
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  )
}

export default function CierreSemanalClient({ cierres, ultimoVigenteId, sugerenciaDesde, hoy, movimientosPendientes }: Props) {
  const router = useRouter()
  const toast = useToast()
  const [wizardAbierto, setWizardAbierto] = useState(false)
  const [detalle, setDetalle] = useState<CierreSemanal | null>(null)
  const [anulando, setAnulando] = useState(false)
  const [motivoAnulacion, setMotivoAnulacion] = useState('')

  async function anular(c: CierreSemanal) {
    setAnulando(true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const { error } = await supabase.rpc('anular_cierre_semanal', {
      p_cierre_id: c.id,
      p_anulado_por: user?.id ?? null,
      p_motivo: motivoAnulacion || null,
    })
    setAnulando(false)
    if (error) { toast(error.message, 'error'); return }
    toast('✓ Cierre semanal anulado')
    setDetalle(null)
    setMotivoAnulacion('')
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/caja" className="text-sm text-slate-500 hover:text-slate-700 flex items-center gap-1.5 mb-1">
            <ArrowLeft size={14} /> Volver a Caja
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">Cierre semanal de Caja</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {movimientosPendientes} movimiento{movimientosPendientes !== 1 ? 's' : ''} sin reconciliar todavía
          </p>
        </div>
        <button onClick={() => setWizardAbierto(true)} className="btn-primary flex items-center gap-2">
          <ClipboardCheck size={18} />
          Hacer cierre semanal
        </button>
      </div>

      {cierres.length === 0 ? (
        <div className="card p-10 text-center text-slate-400">
          Todavía no se hizo ningún cierre semanal.
        </div>
      ) : (
        <div className="space-y-3">
          {cierres.map((c) => {
            const esVigente = !c.anulado_en
            const esElMasReciente = c.id === ultimoVigenteId
            return (
              <button
                key={c.id}
                onClick={() => setDetalle(c)}
                className={`w-full text-left card p-4 flex items-center gap-4 hover:border-blue-300 transition-colors ${c.anulado_en ? 'opacity-60' : ''}`}
              >
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${c.anulado_en ? 'bg-slate-100 text-slate-400' : 'bg-blue-100 text-blue-600'}`}>
                  {c.anulado_en ? <XCircle size={18} /> : <CheckCircle2 size={18} />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-800">
                    {formatearFecha(c.fecha_desde)} – {formatearFecha(c.fecha_hasta)}
                    {c.anulado_en && <span className="ml-2 text-xs font-normal text-red-500">(anulado)</span>}
                    {esElMasReciente && <span className="ml-2 text-xs font-normal text-blue-600">· más reciente</span>}
                  </p>
                  <p className="text-xs text-slate-400">Cerrado el {formatearFecha(c.fecha_cierre.slice(0, 10))}</p>
                </div>
                <div className="hidden sm:flex items-center gap-6">
                  <div className="text-right">
                    <p className="text-[11px] text-slate-400 uppercase">Efectivo</p>
                    <Diferencia valor={c.diferencia_efectivo} />
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-slate-400 uppercase">Banco</p>
                    <Diferencia valor={c.diferencia_banco} />
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {wizardAbierto && (
        <HacerCierreModal sugerenciaDesde={sugerenciaDesde} hoy={hoy} onClose={() => setWizardAbierto(false)} />
      )}

      <BottomSheet abierto={!!detalle} onClose={() => { setDetalle(null); setMotivoAnulacion('') }} titulo="Detalle del cierre">
        {detalle && (
          <div className="space-y-4">
            <div>
              <p className="text-sm text-slate-500">Período cerrado</p>
              <p className="text-lg font-bold text-slate-800">{formatearFecha(detalle.fecha_desde)} – {formatearFecha(detalle.fecha_hasta)}</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-xs text-slate-400 uppercase mb-1 flex items-center gap-1"><Banknote size={12} /> Efectivo</p>
                <p className="text-xs text-slate-500">Sistema: {formatearPeso(detalle.saldo_sistema_efectivo)}</p>
                <p className="text-xs text-slate-500">Contado: {formatearPeso(detalle.saldo_contado_efectivo)}</p>
                <div className="mt-1"><Diferencia valor={detalle.diferencia_efectivo} /></div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-xs text-slate-400 uppercase mb-1 flex items-center gap-1"><ArrowLeftRight size={12} /> Banco</p>
                <p className="text-xs text-slate-500">Sistema: {formatearPeso(detalle.saldo_sistema_banco)}</p>
                <p className="text-xs text-slate-500">Confirmado: {formatearPeso(detalle.saldo_confirmado_banco)}</p>
                <div className="mt-1"><Diferencia valor={detalle.diferencia_banco} /></div>
              </div>
            </div>

            {detalle.notas && (
              <div>
                <p className="text-xs text-slate-400 uppercase mb-1">Notas</p>
                <p className="text-sm text-slate-600">{detalle.notas}</p>
              </div>
            )}

            {detalle.anulado_en ? (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 text-sm text-red-700">
                Anulado el {formatearFecha(detalle.anulado_en.slice(0, 10))}
                {detalle.motivo_anulacion && <> — {detalle.motivo_anulacion}</>}
              </div>
            ) : detalle.id === ultimoVigenteId ? (
              <div className="pt-2 space-y-3 border-t border-slate-100">
                <p className="text-xs text-slate-500">
                  Anular este cierre devuelve los movimientos a "sin reconciliar" y elimina los ajustes automáticos que generó (si hubo diferencias).
                </p>
                <input
                  type="text"
                  value={motivoAnulacion}
                  onChange={(e) => setMotivoAnulacion(e.target.value)}
                  placeholder="Motivo de la anulación (opcional)"
                  className="input"
                />
                <button
                  onClick={() => anular(detalle)}
                  disabled={anulando}
                  className="w-full flex items-center justify-center gap-2 bg-red-50 text-red-700 font-medium rounded-lg py-3 disabled:opacity-60"
                >
                  <Undo2 size={16} /> {anulando ? 'Anulando...' : 'Anular cierre'}
                </button>
              </div>
            ) : (
              <div className="bg-slate-50 rounded-lg px-3 py-2.5 text-xs text-slate-500 flex items-center gap-2">
                <Lock size={13} className="shrink-0" /> Solo se puede anular el cierre más reciente (hay uno posterior).
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  )
}
