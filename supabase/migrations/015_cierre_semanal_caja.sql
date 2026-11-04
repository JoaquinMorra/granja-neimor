-- ============================================================
-- GRANJA NEIMOR - Cierre Semanal de Caja
-- ============================================================
-- Reconciliación periódica (no necesariamente cada 7 días exactos: el
-- usuario elige el rango cada vez, igual que el período personalizado
-- que ya existe en /caja) entre lo que dice el sistema y lo que hay
-- realmente en efectivo/banco. No reemplaza el Cierre de Mes: son cosas
-- distintas que conviven (una caja puede cerrarse varias veces dentro
-- de un mismo mes contable).

-- ============================================================
-- VISTA: vista_saldos_caja (saldo acumulado total, efectivo/banco)
-- ============================================================
-- Igual criterio que vista_saldos_clientes: siempre sin filtrar, para que
-- cualquier pantalla pueda confiar en que es "el saldo real a hoy".
CREATE OR REPLACE VIEW vista_saldos_caja AS
SELECT
  COALESCE(SUM(CASE
    WHEN medio_pago = 'EFECTIVO' AND tipo = 'INGRESO' THEN monto
    WHEN medio_pago = 'EFECTIVO' AND tipo = 'EGRESO'  THEN -monto
    ELSE 0
  END), 0) AS saldo_efectivo,
  COALESCE(SUM(CASE
    WHEN medio_pago = 'TRANSFERENCIA' AND tipo = 'INGRESO' THEN monto
    WHEN medio_pago = 'TRANSFERENCIA' AND tipo = 'EGRESO'  THEN -monto
    ELSE 0
  END), 0) AS saldo_banco,
  COALESCE(SUM(CASE WHEN tipo = 'INGRESO' THEN monto ELSE -monto END), 0) AS saldo_total
FROM caja;

-- ============================================================
-- VISTA: vista_caja_running (saldo acumulado tipo extracto bancario)
-- ============================================================
-- Calculada sobre TODA la tabla, sin filtro de fecha (por eso es una vista
-- y no una query ad-hoc): quien la consulte puede filtrar por fecha/tipo/
-- categoría/etc. sobre el resultado sin romper el acumulado, exactamente
-- igual que vista_saldos_clientes.
CREATE OR REPLACE VIEW vista_caja_running AS
SELECT
  c.*,
  SUM(CASE
    WHEN c.medio_pago = 'EFECTIVO' AND c.tipo = 'INGRESO' THEN c.monto
    WHEN c.medio_pago = 'EFECTIVO' AND c.tipo = 'EGRESO'  THEN -c.monto
    ELSE 0
  END) OVER (ORDER BY c.fecha, c.created_at) AS saldo_acum_efectivo,
  SUM(CASE
    WHEN c.medio_pago = 'TRANSFERENCIA' AND c.tipo = 'INGRESO' THEN c.monto
    WHEN c.medio_pago = 'TRANSFERENCIA' AND c.tipo = 'EGRESO'  THEN -c.monto
    ELSE 0
  END) OVER (ORDER BY c.fecha, c.created_at) AS saldo_acum_banco,
  SUM(CASE WHEN c.tipo = 'INGRESO' THEN c.monto ELSE -c.monto END)
    OVER (ORDER BY c.fecha, c.created_at) AS saldo_acum_total
FROM caja c;

-- ============================================================
-- TABLA: cierres_semanales
-- ============================================================
CREATE TABLE IF NOT EXISTS cierres_semanales (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha_desde                DATE NOT NULL,
  fecha_hasta                 DATE NOT NULL,
  fecha_cierre                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cerrado_por                 UUID REFERENCES auth.users(id),

  -- Efectivo: lo que decía el sistema vs. lo que se contó físicamente
  saldo_sistema_efectivo      NUMERIC(12,2) NOT NULL,
  saldo_contado_efectivo       NUMERIC(12,2) NOT NULL,
  diferencia_efectivo          NUMERIC(12,2) NOT NULL DEFAULT 0, -- contado - sistema

  -- Banco: lo que decía el sistema vs. lo que figura en el resumen bancario
  saldo_sistema_banco          NUMERIC(12,2) NOT NULL,
  saldo_confirmado_banco        NUMERIC(12,2) NOT NULL,
  diferencia_banco             NUMERIC(12,2) NOT NULL DEFAULT 0,

  -- Si hubo diferencia, se genera un movimiento de ajuste en caja para que
  -- el saldo del sistema quede igual al real contado/confirmado. Se guarda
  -- la referencia para poder deshacerlo con precisión al anular el cierre.
  ajuste_efectivo_caja_id      UUID REFERENCES caja(id),
  ajuste_banco_caja_id         UUID REFERENCES caja(id),

  notas                       TEXT,

  anulado_en                  TIMESTAMPTZ,
  anulado_por                  UUID REFERENCES auth.users(id),
  motivo_anulacion             TEXT,

  CHECK (fecha_hasta >= fecha_desde)
);

CREATE INDEX IF NOT EXISTS idx_cierres_semanales_fechas ON cierres_semanales(fecha_desde, fecha_hasta);

ALTER TABLE cierres_semanales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Autenticados leen cierres_semanales"    ON cierres_semanales FOR SELECT TO authenticated USING (true);
CREATE POLICY "Autenticados escriben cierres_semanales" ON cierres_semanales FOR ALL    TO authenticated USING (true) WITH CHECK (true);

-- ============================================================
-- ALTERAR caja: cierre_semanal_id
-- ============================================================
ALTER TABLE caja ADD COLUMN IF NOT EXISTS cierre_semanal_id UUID REFERENCES cierres_semanales(id);
CREATE INDEX IF NOT EXISTS idx_caja_cierre_semanal_id ON caja(cierre_semanal_id);

-- ============================================================
-- TRIGGER: bloqueo de caja ampliado (cierre de mes + cierre semanal)
-- ============================================================
-- Reemplaza trg_bloquear_caja (que usaba bloquear_si_cerrado_total, función
-- compartida con produccion_diaria — esa tabla sigue usando la función
-- original sin cambios). El bloqueo por cierre de mes se mantiene idéntico;
-- se agrega el bloqueo por cierre semanal, con dos salidas angostas:
--   1) el propio Cierre de Mes tiene que poder seguir etiquetando
--      (UPDATE ... SET cierre_id = ...) un movimiento que ya está
--      semanalmente cerrado — el cierre semanal es más granular y no
--      puede trabar al mensual — así que si la única columna que cambia
--      es cierre_id, se deja pasar.
--   2) la propia función de anulación de cierre semanal puede "destrabar"
--      los movimientos vía una bandera de sesión, sin abrir esa puerta
--      para cualquier otra edición.
CREATE OR REPLACE FUNCTION bloquear_si_cerrado_caja()
RETURNS TRIGGER AS $$
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.cierre_id IS NOT NULL)
     OR (TG_OP = 'UPDATE' AND OLD.cierre_id IS NOT NULL) THEN
    RAISE EXCEPTION 'No se puede modificar/borrar un movimiento de caja que ya pertenece a un cierre de mes';
  END IF;

  IF current_setting('app.bypass_cierre_semanal', true) IS DISTINCT FROM 'true' THEN
    IF TG_OP = 'DELETE' AND OLD.cierre_semanal_id IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede borrar un movimiento de caja que ya pertenece a un cierre semanal (anulá el cierre semanal primero)';
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.cierre_semanal_id IS NOT NULL THEN
      IF NEW.fecha IS DISTINCT FROM OLD.fecha
         OR NEW.tipo IS DISTINCT FROM OLD.tipo
         OR NEW.categoria IS DISTINCT FROM OLD.categoria
         OR NEW.descripcion IS DISTINCT FROM OLD.descripcion
         OR NEW.monto IS DISTINCT FROM OLD.monto
         OR NEW.medio_pago IS DISTINCT FROM OLD.medio_pago
         OR NEW.cierre_semanal_id IS DISTINCT FROM OLD.cierre_semanal_id
      THEN
        RAISE EXCEPTION 'No se puede modificar un movimiento de caja que ya pertenece a un cierre semanal (anulá el cierre semanal primero)';
      END IF;
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_bloquear_caja ON caja;
CREATE TRIGGER trg_bloquear_caja
  BEFORE UPDATE OR DELETE ON caja
  FOR EACH ROW EXECUTE FUNCTION bloquear_si_cerrado_caja();

-- ============================================================
-- RPC: crear_cierre_semanal
-- ============================================================
-- p_saldo_contado_efectivo / p_saldo_confirmado_banco: lo que el usuario
-- contó/confirmó físicamente en el paso de conteo del wizard.
-- Calcula el saldo "según el sistema" a fecha_hasta de forma acumulada
-- (no solo lo del rango: el saldo de caja siempre es acumulado desde el
-- origen, igual que una cuenta bancaria), genera el/los movimientos de
-- ajuste si hay diferencia, y marca como cerrados (cierre_semanal_id)
-- todos los movimientos sueltos con fecha <= fecha_hasta.
CREATE OR REPLACE FUNCTION crear_cierre_semanal(
  p_fecha_desde            DATE,
  p_fecha_hasta             DATE,
  p_saldo_contado_efectivo  NUMERIC,
  p_saldo_confirmado_banco  NUMERIC,
  p_cerrado_por             UUID,
  p_notas                   TEXT DEFAULT NULL
) RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_cierre_id UUID;
  v_saldo_sistema_efectivo NUMERIC;
  v_saldo_sistema_banco NUMERIC;
  v_diferencia_efectivo NUMERIC;
  v_diferencia_banco NUMERIC;
  v_ajuste_efectivo_id UUID;
  v_ajuste_banco_id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM cierres_semanales WHERE fecha_hasta > p_fecha_hasta AND anulado_en IS NULL) THEN
    RAISE EXCEPTION 'Ya existe un cierre semanal posterior a esta fecha';
  END IF;

  SELECT
    COALESCE(SUM(CASE
      WHEN medio_pago = 'EFECTIVO' AND tipo = 'INGRESO' THEN monto
      WHEN medio_pago = 'EFECTIVO' AND tipo = 'EGRESO'  THEN -monto
      ELSE 0
    END), 0),
    COALESCE(SUM(CASE
      WHEN medio_pago = 'TRANSFERENCIA' AND tipo = 'INGRESO' THEN monto
      WHEN medio_pago = 'TRANSFERENCIA' AND tipo = 'EGRESO'  THEN -monto
      ELSE 0
    END), 0)
  INTO v_saldo_sistema_efectivo, v_saldo_sistema_banco
  FROM caja
  WHERE fecha <= p_fecha_hasta;

  v_diferencia_efectivo := p_saldo_contado_efectivo - v_saldo_sistema_efectivo;
  v_diferencia_banco := p_saldo_confirmado_banco - v_saldo_sistema_banco;

  INSERT INTO cierres_semanales (
    fecha_desde, fecha_hasta, cerrado_por,
    saldo_sistema_efectivo, saldo_contado_efectivo, diferencia_efectivo,
    saldo_sistema_banco, saldo_confirmado_banco, diferencia_banco,
    notas
  ) VALUES (
    p_fecha_desde, p_fecha_hasta, p_cerrado_por,
    v_saldo_sistema_efectivo, p_saldo_contado_efectivo, v_diferencia_efectivo,
    v_saldo_sistema_banco, p_saldo_confirmado_banco, v_diferencia_banco,
    p_notas
  )
  RETURNING id INTO v_cierre_id;

  IF v_diferencia_efectivo <> 0 THEN
    INSERT INTO caja (fecha, tipo, medio_pago, categoria, descripcion, monto, cierre_semanal_id)
    VALUES (
      p_fecha_hasta,
      CASE WHEN v_diferencia_efectivo > 0 THEN 'INGRESO' ELSE 'EGRESO' END,
      'EFECTIVO',
      'Ajuste de cierre',
      'Ajuste por diferencia de efectivo en cierre semanal del ' || p_fecha_desde || ' al ' || p_fecha_hasta,
      ABS(v_diferencia_efectivo),
      v_cierre_id
    )
    RETURNING id INTO v_ajuste_efectivo_id;
  END IF;

  IF v_diferencia_banco <> 0 THEN
    INSERT INTO caja (fecha, tipo, medio_pago, categoria, descripcion, monto, cierre_semanal_id)
    VALUES (
      p_fecha_hasta,
      CASE WHEN v_diferencia_banco > 0 THEN 'INGRESO' ELSE 'EGRESO' END,
      'TRANSFERENCIA',
      'Ajuste de cierre',
      'Ajuste por diferencia de banco en cierre semanal del ' || p_fecha_desde || ' al ' || p_fecha_hasta,
      ABS(v_diferencia_banco),
      v_cierre_id
    )
    RETURNING id INTO v_ajuste_banco_id;
  END IF;

  UPDATE cierres_semanales SET
    ajuste_efectivo_caja_id = v_ajuste_efectivo_id,
    ajuste_banco_caja_id = v_ajuste_banco_id
  WHERE id = v_cierre_id;

  -- Importante: acotado a [fecha_desde, fecha_hasta], NO "todo lo suelto
  -- hasta esta fecha" — el primer cierre semanal que se haga va a tener
  -- años de historial previo con cierre_semanal_id NULL (la columna recién
  -- se crea en esta migración), y gran parte de ese historial ya pertenece
  -- a un cierre de mes cerrado: si el UPDATE no tuviera este límite inferior,
  -- intentaría re-etiquetar todo ese historial viejo y el trigger de
  -- bloqueo por cierre de mes abortaría la transacción entera. Los
  -- ajustes recién creados ya nacieron con cierre_semanal_id puesto, así
  -- que este UPDATE no los vuelve a tocar.
  UPDATE caja SET cierre_semanal_id = v_cierre_id
  WHERE fecha >= p_fecha_desde AND fecha <= p_fecha_hasta AND cierre_semanal_id IS NULL;

  RETURN v_cierre_id;
END;
$$;

-- ============================================================
-- RPC: anular_cierre_semanal
-- ============================================================
CREATE OR REPLACE FUNCTION anular_cierre_semanal(
  p_cierre_id UUID,
  p_anulado_por UUID,
  p_motivo TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_cierre cierres_semanales%ROWTYPE;
BEGIN
  SELECT * INTO v_cierre FROM cierres_semanales WHERE id = p_cierre_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El cierre semanal % no existe', p_cierre_id;
  END IF;
  IF v_cierre.anulado_en IS NOT NULL THEN
    RAISE EXCEPTION 'Este cierre semanal ya está anulado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM cierres_semanales
    WHERE fecha_hasta > v_cierre.fecha_hasta AND anulado_en IS NULL AND id <> p_cierre_id
  ) THEN
    RAISE EXCEPTION 'Hay un cierre semanal posterior sin anular: anulá primero el más reciente';
  END IF;

  -- Bandera de sesión: le permite a este UPDATE/DELETE pasar por encima
  -- del trigger de bloqueo, sin abrir esa puerta para nada más. Queda
  -- activa solo durante esta transacción (is_local = true).
  PERFORM set_config('app.bypass_cierre_semanal', 'true', true);

  IF v_cierre.ajuste_efectivo_caja_id IS NOT NULL THEN
    DELETE FROM caja WHERE id = v_cierre.ajuste_efectivo_caja_id;
  END IF;
  IF v_cierre.ajuste_banco_caja_id IS NOT NULL THEN
    DELETE FROM caja WHERE id = v_cierre.ajuste_banco_caja_id;
  END IF;

  UPDATE caja SET cierre_semanal_id = NULL WHERE cierre_semanal_id = p_cierre_id;

  UPDATE cierres_semanales SET
    anulado_en = NOW(),
    anulado_por = p_anulado_por,
    motivo_anulacion = p_motivo
  WHERE id = p_cierre_id;
END;
$$;
