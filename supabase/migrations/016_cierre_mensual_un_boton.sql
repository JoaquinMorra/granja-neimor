-- ============================================================
-- GRANJA NEIMOR - Cierre de Mes: flujo de un solo botón + anulación
-- ============================================================
-- El flujo anterior (elegir fechas a mano, revisar 4 secciones con tablas
-- enteras, escribir notas por sección) era demasiado trabajo para algo que
-- se hace todos los meses. Esto agrega:
--   1) anulado_en/anulado_por/motivo_anulacion en cierres_mensuales, igual
--      criterio que cierres_semanales.
--   2) anular_cierre_mensual(): destraba las 4 tablas (ventas, caja,
--      compras_proveedor, produccion_diaria) y marca el cierre como
--      anulado, para poder deshacer un cierre hecho por error.
--   3) Los 4 triggers de bloqueo por cierre de mes (uno por tabla) ahora
--      dejan pasar, bajo una bandera de sesión, el único cambio que hace
--      la anulación: pisar cierre_id a NULL. Nada más queda permitido.
--   4) El UNIQUE(anio, mes) pasa a ser un índice parcial que solo mira los
--      cierres NO anulados, para poder volver a cerrar el mismo mes/año
--      después de anular un cierre hecho por error.
-- No se toca confirmar_cierre_mensual: sigue siendo el mismo INSERT +
-- marcado atómico de siempre, solo cambia quién y cómo lo llama desde el
-- frontend (ver app/(dashboard)/cierres).

-- ============================================================
-- cierres_mensuales: columnas de anulación
-- ============================================================
ALTER TABLE cierres_mensuales ADD COLUMN IF NOT EXISTS anulado_en TIMESTAMPTZ;
ALTER TABLE cierres_mensuales ADD COLUMN IF NOT EXISTS anulado_por UUID REFERENCES auth.users(id);
ALTER TABLE cierres_mensuales ADD COLUMN IF NOT EXISTS motivo_anulacion TEXT;

ALTER TABLE cierres_mensuales DROP CONSTRAINT IF EXISTS cierres_mensuales_anio_mes_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cierres_mensuales_anio_mes_activo
  ON cierres_mensuales(anio, mes) WHERE anulado_en IS NULL;

-- ============================================================
-- produccion_diaria: permitir destrabar cierre_id bajo la bandera
-- ============================================================
CREATE OR REPLACE FUNCTION bloquear_si_cerrado_total()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.cierre_id IS NOT NULL THEN
    RAISE EXCEPTION 'No se puede borrar un registro de % que ya pertenece a un cierre de mes', TG_TABLE_NAME;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.cierre_id IS NOT NULL THEN
    IF current_setting('app.bypass_cierre_mensual', true) = 'true' AND NEW.cierre_id IS NULL THEN
      RETURN NEW; -- único caso permitido: anular_cierre_mensual destrabando el cierre_id
    END IF;
    RAISE EXCEPTION 'No se puede modificar/borrar un registro de % que ya pertenece a un cierre de mes', TG_TABLE_NAME;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- ventas: mismo criterio, preservando las columnas que ya se podían
-- seguir editando después de cerrado (estado/método/monto cobrado/debe)
-- ============================================================
CREATE OR REPLACE FUNCTION bloquear_si_cerrado_ventas()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.cierre_id IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede borrar una venta que ya pertenece a un cierre de mes';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.cierre_id IS NOT NULL THEN
    IF current_setting('app.bypass_cierre_mensual', true) = 'true' AND NEW.cierre_id IS NULL THEN
      RETURN NEW;
    END IF;

    IF NEW.cierre_id IS DISTINCT FROM OLD.cierre_id
       OR NEW.fecha IS DISTINCT FROM OLD.fecha
       OR NEW.cliente IS DISTINCT FROM OLD.cliente
       OR NEW.tipo_venta IS DISTINCT FROM OLD.tipo_venta
       OR NEW.cantidad IS DISTINCT FROM OLD.cantidad
       OR NEW.equivalente_huevos IS DISTINCT FROM OLD.equivalente_huevos
       OR NEW.producto_id IS DISTINCT FROM OLD.producto_id
       OR NEW.precio_unitario IS DISTINCT FROM OLD.precio_unitario
       OR NEW.precio_oficial IS DISTINCT FROM OLD.precio_oficial
       OR NEW.precio_modificado IS DISTINCT FROM OLD.precio_modificado
       OR NEW.motivo_precio IS DISTINCT FROM OLD.motivo_precio
    THEN
      RAISE EXCEPTION 'Esta venta pertenece a un cierre de mes: solo se puede actualizar estado, método de pago, monto cobrado, monto debe y notas';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- compras_proveedor: mismo criterio, preservando la lógica de anulación
-- de compras (011_anulacion_compras.sql)
-- ============================================================
CREATE OR REPLACE FUNCTION bloquear_si_cerrado_compras()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.cierre_id IS NOT NULL THEN
      RAISE EXCEPTION 'No se puede borrar una compra que ya pertenece a un cierre de mes';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.cierre_id IS NOT NULL THEN
    IF current_setting('app.bypass_cierre_mensual', true) = 'true' AND NEW.cierre_id IS NULL THEN
      RETURN NEW;
    END IF;

    IF NEW.cierre_id IS DISTINCT FROM OLD.cierre_id
       OR NEW.proveedor_id IS DISTINCT FROM OLD.proveedor_id
       OR NEW.fecha IS DISTINCT FROM OLD.fecha
       OR NEW.descripcion IS DISTINCT FROM OLD.descripcion
       OR NEW.cantidad IS DISTINCT FROM OLD.cantidad
       OR NEW.unidad IS DISTINCT FROM OLD.unidad
       OR NEW.precio_unitario IS DISTINCT FROM OLD.precio_unitario
       OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.vencimiento IS DISTINCT FROM OLD.vencimiento
       OR NEW.kg_alimento IS DISTINCT FROM OLD.kg_alimento
       OR NEW.anulada_en IS DISTINCT FROM OLD.anulada_en
       OR NEW.anulada_por IS DISTINCT FROM OLD.anulada_por
       OR NEW.motivo_anulacion IS DISTINCT FROM OLD.motivo_anulacion
    THEN
      RAISE EXCEPTION 'Esta compra pertenece a un cierre de mes: solo se puede actualizar estado, monto pagado y notas';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================
-- caja: mismo criterio sobre el bloqueo por cierre de mes (el bloqueo
-- por cierre semanal, agregado en 015, queda intacto con su propia
-- bandera app.bypass_cierre_semanal)
-- ============================================================
CREATE OR REPLACE FUNCTION bloquear_si_cerrado_caja()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.cierre_id IS NOT NULL THEN
    RAISE EXCEPTION 'No se puede modificar/borrar un movimiento de caja que ya pertenece a un cierre de mes';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.cierre_id IS NOT NULL THEN
    IF NOT (current_setting('app.bypass_cierre_mensual', true) = 'true' AND NEW.cierre_id IS NULL) THEN
      RAISE EXCEPTION 'No se puede modificar/borrar un movimiento de caja que ya pertenece a un cierre de mes';
    END IF;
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

-- ============================================================
-- RPC: anular_cierre_mensual
-- ============================================================
-- Solo se puede anular el cierre mensual más reciente (no anulado), para
-- no dejar huecos sueltos en el medio de la historia — mismo criterio que
-- anular_cierre_semanal.
CREATE OR REPLACE FUNCTION anular_cierre_mensual(
  p_cierre_id UUID,
  p_anulado_por UUID,
  p_motivo TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_cierre cierres_mensuales%ROWTYPE;
BEGIN
  SELECT * INTO v_cierre FROM cierres_mensuales WHERE id = p_cierre_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El cierre mensual % no existe', p_cierre_id;
  END IF;
  IF v_cierre.anulado_en IS NOT NULL THEN
    RAISE EXCEPTION 'Este cierre mensual ya está anulado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM cierres_mensuales
    WHERE fecha_fin > v_cierre.fecha_fin AND anulado_en IS NULL AND id <> p_cierre_id
  ) THEN
    RAISE EXCEPTION 'Hay un cierre mensual posterior sin anular: anulá primero el más reciente';
  END IF;

  PERFORM set_config('app.bypass_cierre_mensual', 'true', true);

  UPDATE ventas             SET cierre_id = NULL WHERE cierre_id = p_cierre_id;
  UPDATE caja                SET cierre_id = NULL WHERE cierre_id = p_cierre_id;
  UPDATE compras_proveedor   SET cierre_id = NULL WHERE cierre_id = p_cierre_id;
  UPDATE produccion_diaria   SET cierre_id = NULL WHERE cierre_id = p_cierre_id;

  UPDATE cierres_mensuales SET
    anulado_en = NOW(),
    anulado_por = p_anulado_por,
    motivo_anulacion = p_motivo
  WHERE id = p_cierre_id;
END;
$$;
