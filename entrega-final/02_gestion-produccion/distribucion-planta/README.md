# Distribución en planta y espagueti · estado actual

Planos de la nave de 110 × 60 m con los datos de hoy, en el mismo formato de la primera entrega. La geometría es la de [`primera-entrega/02_gestion-produccion/distribucion-planta/plano.py`](../../../primera-entrega/02_gestion-produccion/distribucion-planta/plano.py); solo cambian los datos.

| Archivo | Qué es |
|:--|:--|
| `layout_planta_hoy.pdf` / `.png` / `.svg` | Planta con las tres líneas: 160.000 L/día (yogurts 59.253, quesos 44.119 y leche UHT 47.186 L/día) |
| `layout_linea_yogurts_hoy.pdf` / `.png` / `.svg` | Línea de yogurts en color y las demás áreas en gris |
| `espagueti_linea_yogurts_hoy.pdf` / `.png` / `.svg` | Recorridos que se repiten cada día en la línea de yogurts |
| `planos_hoy.py` | Genera los tres planos; exportar con `node ../vsm/exportar.mjs <archivo>.html 2000 1414` |

## Viajes por día en el espagueti

| Ruta | Viajes | Base |
|:--|--:|:--|
| Envases a las llenadoras | 51 | Proporcional a 59.253 L/día de leche a yogurts |
| Leche en polvo y azúcar | 12 | ≈ 2 estibas por lote · 5,8 lotes por día |
| Preparado de fruta | 4 | Canecas de 1.000 kg |
| Analista de calidad | 59 | ≈ 6 muestras por lote + revisión horaria |
| Montacargas a la cámara | 212 | Estibas por día de la simulación en Tecnomatix |
| Montacargas a los muelles | 212 | Ídem |
| Supervisor | 9 | 3 rondas por turno |

Total: ≈ 25,7 km por día, más 8.920 cajas estibadas a mano en U341.

## Con la propuesta

`planos_propuesta.py` genera `layout_planta_propuesta`, `layout_linea_yogurts_propuesta` y `espagueti_linea_yogurts_propuesta` (svg, html, png y pdf) con la misma geometría: la R-LINE ocupa el lugar de U311 y la celda robotizada IRB 660, con su cerramiento y su alcance de 3,15 m, el área de paletizado U341. No se mueve ningún muro.

| Ruta | Viajes | Base |
|:--|--:|:--|
| Envases a las llenadoras | 77 | Proporcional a 89.187 L/día de leche a yogurts |
| Leche en polvo y azúcar | 17 | ≈ 2 estibas por lote · 8,6 lotes por día |
| Preparado de fruta | 4 | Canecas de 1.000 kg |
| Analista de calidad | 75 | ≈ 6 muestras por lote + revisión horaria |
| Montacargas a la cámara | 317 | 13.313 cajas / 42 cajas por estiba |
| Montacargas a los muelles | 317 | Ídem |
| Supervisor | 9 | 3 rondas por turno |

Total: ≈ 34,7 km por día y ninguna caja estibada a mano. Por cada 1.000 L de leche se recorren 389 m, frente a 433 m hoy.
