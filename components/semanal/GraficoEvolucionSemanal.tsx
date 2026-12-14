'use client'

import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'
import { formatearPeso } from '@/lib/utils'

type Punto = { label: string; inicio: string; cajones: number; facturado: number }

export default function GraficoEvolucionSemanal({ data, semanaSeleccionadaInicio }: {
  data: Punto[]
  semanaSeleccionadaInicio: string
}) {
  const promedioCajones = data.length > 0 ? data.reduce((s, d) => s + d.cajones, 0) / data.length : 0

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
        <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} angle={-25} textAnchor="end" height={50} />
        <YAxis yAxisId="cajones" tick={{ fontSize: 11 }} width={40} />
        <YAxis yAxisId="facturado" orientation="right" tick={{ fontSize: 11 }} width={55} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
        <Tooltip
          formatter={(value: number, name: string) => [name === 'Facturado' ? formatearPeso(value) : value.toFixed(1), name]}
          labelStyle={{ fontWeight: 600 }}
        />
        <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine yAxisId="cajones" y={promedioCajones} stroke="#94a3b8" strokeDasharray="4 4" />
        {data.map((d) =>
          d.inicio === semanaSeleccionadaInicio ? (
            <ReferenceLine key={d.inicio} x={d.label} stroke="#3b82f6" strokeOpacity={0.25} strokeWidth={14} yAxisId="cajones" />
          ) : null
        )}
        <Line yAxisId="cajones" type="monotone" dataKey="cajones" name="Cajones" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
        <Line yAxisId="facturado" type="monotone" dataKey="facturado" name="Facturado" stroke="#16a34a" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}
