# Badge
Etiqueta compacta de contorno que comunica el estado operativo de una unidad o un aviso breve.

- Estilo sobrio: fondo `bg-surface`, borde 1px `border-strong`, texto `ink`. **Sin rellenos de color.** El color vive solo en el punto de 7px.
- Variantes (solo cambian el punto): `--moving` (En marcha, `success`), `--idle` (Ralentí, `warning`), `--stopped` (Detenida, `ink-subtle`), `--offline` (Sin señal, `danger`).
- `--info` para avisos neutros (texto `ink-muted`); combínalo con `--plain` para quitar el punto, p. ej. "Sin llave iButton".
- Texto en sentence case, una o dos palabras. El texto siempre nombra el estado: el color nunca es la única señal.
- El consumidor aporta el texto; la variante se elige por estado, no por gusto.
