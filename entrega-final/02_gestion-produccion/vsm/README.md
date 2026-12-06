# VSM · estado actual

Mapa de flujo de valor del estado actual de la línea de yogurts, en notación de Rother y Shook. El uso de cada equipo sale de la simulación de 12 semanas en Tecnomatix ([`../simulacion-tecnomatix/linea-yogurts-hoy`](../simulacion-tecnomatix/linea-yogurts-hoy)).

| Dato | Valor |
|:--|--:|
| Leche cruda a yogurts | 59.253 L/día |
| Cajas por día | 8.920 |
| Takt | 4,1 h por lote (35 lotes por semana) |
| Uso del día de U311 (cuello de botella) | 83 % |
| Lead time de un lote de fresa | 35,4 h |
| Tiempo de valor agregado | 10,5 h (30 %) |

| Archivo | Qué es |
|:--|:--|
| `vsm_linea_yogurts_hoy.pdf` / `.png` / `.svg` | El VSM |
| `vsm_hoy.py` | Lo genera desde `resultados_hoy.json` |
| `vsm_planta_hoy.pdf` / `.png` / `.svg` | VSM de la planta completa: tronco común de 160.000 L/día y las tres líneas. Yogurts con el uso de Tecnomatix; quesos (44.119 L/día, 30 lotes por semana) y leche UHT (47.186 L/día, 29 lotes por semana) con los lotes por día del estado actual |
| `vsm_planta_hoy.py` | Lo genera (`node exportar.mjs vsm_planta_hoy.html 1800 1200`) |
| `exportar.mjs` | Exporta el HTML a PNG y PDF: `node exportar.mjs vsm_linea_yogurts_hoy.html 1800 1100` |
