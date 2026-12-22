# Rediseño del módulo Telemetría con el sistema de diseño Trackvel

Aplica este sistema de diseño al módulo de Telemetría (empezando por la vista "Unidades en vivo"). Cambia solo la capa visual: no toques la lógica, las llamadas a la API ni los datos.

## Qué leer y en qué orden
1. `README.md`: principios, uso de colores, tipografía, voz y reglas. Es la fuente de verdad.
2. `tokens.css`: variables CSS (tema claro y oscuro). Úsalas siempre en lugar de escribir colores o tamaños sueltos. `tokens.json` tiene los mismos valores con notas de uso.
3. `components/bundle.css`: estilos de referencia de cada componente (prefijo `tv-`).
4. `components/<Componente>/README.md`: reglas de cada componente. `preview.html` muestra el marcado de ejemplo.
5. `components/LiveUnitsScreen/preview.html`: la pantalla "Unidades en vivo" completa, tal como debe quedar (estructura, rejilla, jerarquía).

## Pasos
1. Revisa el stack del proyecto (framework, librería de estilos, componentes existentes) antes de cambiar nada.
2. Integra los tokens: importa `tokens.css` de forma global o tradúcelo a la configuración del proyecto (por ejemplo, el theme de Tailwind) con los mismos nombres.
3. Carga las fuentes IBM Plex Sans e IBM Plex Mono (Google Fonts o self-hosted).
4. Adapta los componentes existentes al estilo de `bundle.css` (no hace falta copiar las clases `tv-` si el proyecto usa otro sistema; lo que importa es el resultado visual).
5. Rehace la vista "Unidades en vivo" siguiendo `LiveUnitsScreen/preview.html`, conectada a los datos reales.
6. Usa iconos de Lucide de 16px con trazo 1.75.

## Reglas clave
- Todas las cifras, placas y ejes van en IBM Plex Mono con `font-variant-numeric: tabular-nums`.
- Badges de contorno, sin relleno de color: el color va solo en el punto.
- Colores fijos por serie: velocidad `--primary`, RPM `--teal`, combustible `--accent`.
- Tarjetas con borde de 1px y una sola sombra suave (`--shadow-card`).
- El tema oscuro se activa con `data-theme="dark"` en `<html>`.
- El logotipo es provisional (texto TRACKVEL): usa el logo oficial del proyecto si existe.
