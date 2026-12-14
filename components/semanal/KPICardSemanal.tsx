'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, TrendingUp, TrendingDown } from 'lucide-react'
import type { Variacion } from '@/lib/semanal/datos'

const COLOR_SEMAFORO: Record<Variacion['semaforo'], string> = {
  verde: 'bg-green-500',
  amarillo: 'bg-amber-400',
  rojo: 'bg-red-500',
  gris: 'bg-slate-300',
}

function VariacionTag({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-xs text-slate-300">— sin dato previo</span>
  const positivo = pct > 0.0001
  const negativo = pct < -0.0001
  const color = positivo ? 'text-green-700' : negativo ? 'text-red-700' : 'text-slate-500'
  return (
    <span className={`text-xs font-semibold inline-flex items-center gap-0.5 ${color}`}>
      {positivo && <TrendingUp size={11} />}
      {negativo && <TrendingDown size={11} />}
      {positivo ? '+' : ''}{(pct * 100).toFixed(0)}%
    </span>
  )
}

type Props = {
  titulo: string
  valor: string
  variacion: Variacion
  sublabel?: string
  detalle?: { label: string; valor: string }[]
  // Para Card 7 (Deuda total): esa compara contra "cierre de semana
  // anterior", no contra un promedio de 4 semanas — este texto reemplaza
  // la segunda línea en vez de mostrar "vs prom. 4 sem.".
  notaVariacionSecundaria?: string
}

// Card de KPI para /semanal: semáforo + valor grande + variación vs semana
// anterior (principal) y vs promedio de 4 semanas (chica, debajo) + detalle
// opcional desplegable (reemplaza al "tooltip" de la spec: en mobile no hay
// hover, así que es tap-to-expand).
export default function KPICardSemanal({ titulo, valor, variacion, sublabel, detalle, notaVariacionSecundaria }: Props) {
  const [abierto, setAbierto] = useState(false)

  return (
    <div className="card p-4">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className={`w-2 h-2 rounded-full shrink-0 ${COLOR_SEMAFORO[variacion.semaforo]}`} />
        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">{titulo}</p>
      </div>
      <p className="text-2xl font-bold text-slate-800 truncate">{valor}</p>
      {sublabel && <p className="text-xs text-slate-400 mt-0.5">{sublabel}</p>}

      <div className="flex items-center justify-between mt-2">
        <VariacionTag pct={variacion.vsSemanaAnterior} />
        {detalle && detalle.length > 0 && (
          <button onClick={() => setAbierto((v) => !v)} className="text-slate-300 hover:text-slate-500">
            {abierto ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        )}
      </div>
      <p className="text-[11px] text-slate-400 mt-0.5">
        {notaVariacionSecundaria ?? (
          <>vs prom. 4 sem.: {variacion.vsPromedio4Semanas === null ? '—' : `${variacion.vsPromedio4Semanas > 0 ? '+' : ''}${(variacion.vsPromedio4Semanas * 100).toFixed(0)}%`}</>
        )}
      </p>

      {abierto && detalle && (
        <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
          {detalle.map((d) => (
            <div key={d.label} className="flex justify-between text-xs">
              <span className="text-slate-500">{d.label}</span>
              <span className="font-medium text-slate-700">{d.valor}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
