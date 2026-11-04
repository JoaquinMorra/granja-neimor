import type { Caja } from '@/types'

// CSV en vez de un .xlsx real: evita sumar una librería nueva al proyecto
// (xlsx/exceljs) solo para esto. Excel abre CSV sin problema, y con el BOM
// al principio detecta UTF-8 solo (no rompe tildes/ñ).
export function exportarCajaCSV(movimientos: Caja[], nombreArchivo: string) {
  const headers = ['Fecha', 'Tipo', 'Medio', 'Categoría', 'Descripción', 'Monto']
  const filas = movimientos.map((m) => [
    m.fecha,
    m.tipo,
    m.medio_pago === 'TRANSFERENCIA' ? 'Transferencia' : 'Efectivo',
    m.categoria,
    m.descripcion ?? '',
    String(m.monto),
  ])

  const csv = [headers, ...filas]
    .map((fila) => fila.map((celda) => `"${String(celda).replace(/"/g, '""')}"`).join(','))
    .join('\n')

  const bom = '﻿'
  const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombreArchivo
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
