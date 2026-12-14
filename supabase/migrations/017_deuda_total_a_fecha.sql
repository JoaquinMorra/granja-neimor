-- ============================================================
-- GRANJA NEIMOR - Vista Semanal de Control: deuda total a una fecha pasada
-- ============================================================
-- vista_saldos_clientes (014) solo sabe calcular la deuda "a hoy" (suma
-- ventas.monto_debe, que es mutable: cambia cada vez que se registra un
-- pago). Para la Vista Semanal necesitamos poder preguntar "¿cuánta deuda
-- había pendiente al cierre de tal semana pasada?" — un valor histórico
-- que NO se puede leer directo de ninguna columna, hay que reconstruirlo:
--
--   deuda_a_fecha(F) = (total facturado en ventas con fecha <= F)
--                     - (total efectivamente cobrado, vía pagos con
--                        fecha_pago <= F, de esas mismas ventas)
--
-- pagos/pagos_ventas son el registro inmutable de qué se cobró y cuándo
-- (013_pagos_cuenta_corriente.sql), así que sirven para reconstruir el
-- estado pasado sin tocar ningún dato existente.
--
-- Los índices por fecha que pide la spec (ventas/caja/produccion) ya
-- existen desde 001_initial.sql — no hace falta volver a crearlos.
CREATE OR REPLACE FUNCTION deuda_total_a_fecha(p_fecha DATE)
RETURNS NUMERIC
LANGUAGE sql STABLE
AS $$
  SELECT COALESCE(SUM(v.monto_cobrado + v.monto_debe), 0) - COALESCE((
    SELECT SUM(pv.monto_asignado)
    FROM pagos_ventas pv
    JOIN pagos p ON p.id = pv.pago_id
    JOIN ventas v2 ON v2.id = pv.venta_id
    WHERE p.fecha_pago <= p_fecha AND v2.fecha <= p_fecha
  ), 0)
  FROM ventas v
  WHERE v.fecha <= p_fecha;
$$;
