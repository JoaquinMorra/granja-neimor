-- ============================================================
-- GRANJA NEIMOR - Mercado: gestión de fiados
-- ============================================================
-- Saldo fiado del Mercado como un contador acumulado único (sin
-- clientes individuales, a diferencia de las deudas de Granja en
-- `ventas`). Sube cuando un cierre de venta vende más de lo que cobra
-- ese día, baja cuando se cobra un fiado viejo.
--
-- Nota: la spec original referencia una tabla `cierre_venta_mercado`
-- que no existe en este sistema — el cierre de venta del Mercado es
-- `puesto_cierres` (007_puesto_mercado.sql), así que la FK apunta ahí.

CREATE TABLE IF NOT EXISTS mercado_fiados (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha            DATE NOT NULL,
  tipo             TEXT NOT NULL CHECK (tipo IN ('generacion', 'cobro', 'ajuste')),
  monto            NUMERIC(12,2) NOT NULL, -- positivo suma al saldo, negativo resta
  cierre_venta_id  UUID REFERENCES puesto_cierres(id) ON DELETE SET NULL,
  caja_id          UUID REFERENCES caja(id) ON DELETE SET NULL,
  notas            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by       UUID REFERENCES auth.users(id)
);

CREATE INDEX IF NOT EXISTS idx_mercado_fiados_fecha ON mercado_fiados(fecha);
CREATE INDEX IF NOT EXISTS idx_mercado_fiados_cierre ON mercado_fiados(cierre_venta_id);

ALTER TABLE mercado_fiados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Autenticados leen mercado_fiados"    ON mercado_fiados FOR SELECT TO authenticated USING (true);
CREATE POLICY "Autenticados escriben mercado_fiados" ON mercado_fiados FOR ALL    TO authenticated USING (true) WITH CHECK (true);

-- Saldo actual = SUM(monto) FROM mercado_fiados (se calcula en la app,
-- no hace falta una vista — es una sola tabla chica y siempre "a hoy").
