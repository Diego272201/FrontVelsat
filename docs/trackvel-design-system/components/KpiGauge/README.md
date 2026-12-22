# KpiGauge
Tarjeta con medidor de arco (240°) para una lectura CAN en vivo: valor, unidad, escala y zona de alerta.

- Estructura: `tv-card tv-kpi` › `tv-kpi__head` (etiqueta + pista) › `tv-kpi__gauge` (SVG con `tv-kpi__track`, `tv-kpi__zone`, `tv-kpi__bar`) › `tv-kpi__scale`.
- El arco usa `pathLength="100"`; el valor se dibuja con `stroke-dasharray="<pct> 100"`. La zona de alerta (`danger-subtle`) cubre desde el umbral hasta el máximo.
- Tono de la barra: `primary` por defecto; `is-ok` dentro de rango, `is-warn` cerca del umbral, `is-crit` superado, `is-fuel` solo para combustible (naranja `accent`).
- El valor va en `IBM Plex Mono` (estilo `metric-xl`) para que los dígitos no bailen al actualizarse.
- Siempre muestra la escala mínima y máxima; la pista explica el umbral ("Alerta desde 98 °C").
- El consumidor aporta valor, mínimo, máximo y umbral.
