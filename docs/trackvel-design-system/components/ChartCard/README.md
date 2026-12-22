# ChartCard
Tarjeta con una serie temporal: título, unidad, selector de rango y gráfico de línea con área suave.

- Series fijas por magnitud: velocidad → `primary`, RPM → `teal`, combustible → `accent` (con área `accent-subtle`). Mantén el mismo color en toda la app.
- Rejilla horizontal en `border`, 5 líneas; ejes en mono 11px `ink-subtle`. Sin rejilla vertical.
- Línea de 1.5px (2px para combustible); sin puntos salvo en hover.
- Varios gráficos apilados comparten el mismo eje X y el mismo ancho de eje Y (40px) para que las horas se alineen.
