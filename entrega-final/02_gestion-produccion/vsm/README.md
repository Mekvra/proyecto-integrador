# VSM · estado actual

Mapa de flujo de valor del estado actual de la línea de yogurts, en notación de Rother y Shook. Las cifras clave son las del estado actual de la planta; el uso de los demás equipos sale de la simulación de 12 semanas en Tecnomatix ([`../simulacion-tecnomatix/linea-yogurts-hoy`](../simulacion-tecnomatix/linea-yogurts-hoy)).

| Dato | Valor |
|:--|--:|
| Leche cruda a yogurts | 59.961 L/día |
| Cajas por día | 9.132 |
| Takt | 4,1 h por lote (35 lotes por semana) |
| Uso del día de U311 (cuello de botella) | 84,5 % |
| Lead time de un lote de fresa | 35,4 h |
| Tiempo de valor agregado | 16,7 h (47 %) |

| Archivo | Qué es |
|:--|:--|
| `vsm_linea_yogurts_hoy.pdf` / `.png` / `.svg` | El VSM |
| `vsm_hoy.py` | Lo genera desde `resultados_hoy.json` |
| `vsm_planta_hoy.pdf` / `.png` / `.svg` | VSM de la planta completa: tronco común de 160.000 L/día y las tres líneas. Yogurts con el uso de Tecnomatix; quesos (44.119 L/día, 30 lotes por semana) y leche UHT (47.186 L/día, 29 lotes por semana) con los lotes por día del estado actual |
| `vsm_planta_hoy.py` | Lo genera (`node exportar.mjs vsm_planta_hoy.html 1800 1200`) |
| `exportar.mjs` | Exporta el HTML a PNG y PDF: `node exportar.mjs vsm_linea_yogurts_hoy.html 1800 1100` |

## Con la propuesta

`vsm_linea_yogurts_propuesta.pdf` / `.png` / `.svg` es el estado futuro con la misma notación. En azul, lo que cambia: llenadora rotativa R-LINE en U311, celda robotizada IRB 660 en U341 y la información por MES y SCADA (receta y orden al PLC; conteos y alarmas que suben solos). Las cifras clave salen del documento de la propuesta; el resto del uso de los equipos y los envases, de la simulación de 12 semanas con la propuesta.

| Indicador | Hoy | Con la propuesta |
|:--|--:|--:|
| Leche a yogurts | 59.961 L/día | 89.187 L/día |
| Cajas por día | 9.132 | 13.313 (0 a mano) |
| Takt | 4,1 h por lote | 2,77 h por lote (52 lotes por semana) |
| Equipo más cargado | U311, 84,5 % (cuello de botella) | U312, 79,6 % (sin cuello de botella) |
| Lead time de un lote de fresa | 35,4 h | 33,6 h |
| Tiempo de valor agregado | 16,7 h (47 %) | 14,9 h (44 %) |

Se genera con `python vsm_propuesta.py` y `node exportar.mjs vsm_linea_yogurts_propuesta.html 1800 1100`.
