# Trackvel Telemetría

Sistema de diseño de la plataforma de telemetría Trackvel: monitoreo de flotas con datos CAN en tiempo real. Su objetivo es una interfaz **sobria, corporativa y fácil de leer bajo presión**: un operador debe entender el estado de una unidad en menos de tres segundos.

## Principios

1. **Los datos primero.** El color se reserva para estados y series; la estructura (fondos, bordes, texto) es neutra. Si todo es azul, nada destaca.
2. **Un solo acento por significado.** Azul `primary` = acción e interacción. Naranja `accent` = identidad Trackvel y combustible. Verde/ámbar/rojo = estado. Nunca se mezclan los papeles.
3. **Cifras estables.** Todo valor numérico va en `IBM Plex Mono` con dígitos tabulares, para que no "bailen" al actualizarse cada pocos segundos.
4. **Bordes, no sombras.** Tarjetas con borde de 1px en `border` y una única sombra muy suave (`shadow-card`).
5. **Densidad controlada.** Tarjetas con padding `space-4` (16px), separación entre tarjetas 16px, margen de página `space-6` (24px).

## Qué cambia respecto a la versión actual

| Antes | Ahora |
| --- | --- |
| Barra superior azul brillante y ítem activo en bloque azul sólido | Barra en azul marino `nav-bg`; ítem activo en `primary-subtle` con texto `primary` |
| Medidores con colores distintos sin regla | Arco de 240° con pista neutra, zona de alerta marcada y color según estado |
| Valores en la tipografía del texto | Valores en mono tabular (`metric-xl`, `metric`) |
| Tres gráficos con estilos y ejes distintos | Ejes alineados, rejilla común, colores fijos por magnitud y franja de resumen (distancia, consumo, rendimiento, ralentí) |
| Lista de unidades con una fila suelta | Buscador, filtros por estado y fila con placa, estado, conductor y barra de combustible |

## Voz y contenido

- Español neutro, **sentence case** en títulos y botones ("Datos del vehículo", no "DATOS DEL VEHÍCULO"). Mayúsculas solo en los encabezados de grupo de la barra lateral (`overline`).
- Unidades con espacio y separador de miles con coma: `336,330 km`, `84.0 °C`, `27.3 V`.
- Tiempos relativos para datos en vivo ("hace 5 s"); absolutos en reportes (`21/12/2026 11:07`).
- Estados con nombres cortos y consistentes: **En marcha**, **Ralentí**, **Detenida**, **Sin señal**.

## Color

- Fondo de app `bg-canvas`; tarjetas y paneles `bg-surface`; hover y controles `bg-subtle`.
- Texto: `ink` (principal), `ink-muted` (etiquetas), `ink-subtle` (ejes, metadatos; mínimo 12px).
- Estados: `success` / `warning` / `danger`. En los badges el color va solo en el punto; el badge es de contorno y texto neutro, sin relleno. Los fondos `*-subtle` quedan para avisos y zonas de alerta.
- Series de gráficos: velocidad `primary`, RPM `teal`, combustible `accent`. Los colores que deben distinguirse difieren en luminosidad, no solo en tono.
- `accent` (naranja) nunca se usa para texto pequeño: no alcanza contraste sobre blanco.
- Tema oscuro disponible para salas de control; mismos nombres de token.

## Tipografía

- **IBM Plex Sans** para interfaz, **IBM Plex Mono** para cifras, placas y ejes (Google Fonts; `components/bundle.css` los importa).
- Escala: `page-title` 22, `section-title` 15, `body` 14, `body-sm` 13, `label` 12, `overline` 11. Métricas: `metric-xl` 30, `plate` 20, `metric` 14.
- Pesos: 400 texto, 500 etiquetas y valores, 600 títulos. Nada en 700 salvo el wordmark.

## Espaciado y forma

- Escala de 4px: `space-1` 4 · `space-2` 8 · `space-3` 12 · `space-4` 16 · `space-6` 24 · `space-8` 32.
- Radios: `radius-sm` 4 (badges), `radius-md` 6 (botones, inputs, navegación), `radius-lg` 8 (tarjetas). Formas rectas y precisas; nada de píldoras grandes.

## Iconografía

- [Lucide](https://lucide.dev) a 16px, trazo 1.75, color `ink-subtle` en listas y `ink-muted` en navegación.
- Un icono por fila de datos, alineado a la izquierda de la etiqueta. Sin iconos decorativos en títulos.

## Marca

No se recibió el archivo del logotipo, así que las pantallas usan el wordmark tipográfico **TRACKVEL** (VEL en `accent`). Sustitúyelo por el isotipo oficial (SVG) cuando esté disponible en `assets/Logos/`.

## Componentes

Todos son HTML + CSS (prefijo `tv-`, en `components/bundle.css`), sin dependencias de framework:

- **Badge** — estado de la unidad.
- **Button** — primario, secundario, ghost y control segmentado.
- **KpiGauge** — medidor de arco con umbral.
- **DataList** — pares clave–valor de la unidad.
- **UnitItem** — fila de la lista de unidades.
- **Navigation** — barra superior y barra lateral.
- **ChartCard** — serie temporal.
- **LiveUnitsScreen** — la pantalla "Unidades en vivo" completa, rediseñada.
