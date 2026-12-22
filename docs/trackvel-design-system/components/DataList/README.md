# DataList
Lista clave–valor para los datos de la unidad (motor, batería, odómetro, GPS) dentro de una tarjeta.

- `dl.tv-dl` con filas `tv-dl__row`; `dt` etiqueta en `ink-muted` con icono opcional, `dd` valor en mono tabular alineado a la derecha.
- Valores que son palabras ("Encendida", "Cerradas") llevan `is-text` (sans). Color solo cuando el valor es un estado: `is-ok`, `is-warn`, `is-crit`. Las cifras normales van en `ink`.
- El calificativo secundario va en `<small>` ("27.3 V · Cargando").
- Unidades siempre con espacio: `84.0 °C`, `27.6 L`, `336,330 km`.
