# Simulación en Tecnomatix · línea de yogurts

Dos modelos de Plant Simulation 2404, corridos 12 semanas (72 días de producción):

- [`linea-yogurts-hoy/`](linea-yogurts-hoy): estado actual (documento 11).
- [`linea-yogurts-propuesta/`](linea-yogurts-propuesta): con la propuesta (documento 12): 52 lotes por semana, R-LINE en U311 y celda robotizada en U341.
- [`Resultados_Tecnomatix_hoy_y_propuesta.pdf`](Resultados_Tecnomatix_hoy_y_propuesta.pdf): tablas, de dónde sale cada indicador, archivos y capturas.

## Indicadores medidos en los modelos

`medir_kpi.py` abre cada modelo y escribe [`kpi_simulacion.json`](kpi_simulacion.json).

| Indicador | Hoy · documento | Hoy · Tecnomatix | Propuesta · documento | Propuesta · Tecnomatix |
|---|---:|---:|---:|---:|
| OEE de la llenadora de vasos U311 | 69,8 % | 69,3 % | 80,0 % | 79,7 % |
| · Disponibilidad | 90,0 % | 90,1 % | 92,5 % | 92,7 % |
| · Rendimiento × calidad | 77,6 % | 76,9 % | 86,5 % | 86,0 % |
| Takt por lote | 4,11 h | 4,11 h | 2,77 h | 2,77 h |
| Throughput de yogurt | 2.348 kg/h | 2.319 kg/h | 3.435 kg/h | 3.396 kg/h |
| Tiempo de un lote de fresa | 35,4 h (VSM) | 40,7 h | 33,6 h (VSM) | 36,8 h |

- **OEE.** Como en el modelo de la primera entrega, cada llenadora lleva sus datos de máquina:
  - la velocidad nominal;
  - una falla con la disponibilidad del documento y 1 h de reparación;
  - un tiempo de proceso alargado por el rendimiento, la calidad y las 3,5 h diarias de CIP y relevos.

  De la corrida se leen las horas trabajando, las horas en falla y los envases llenados:
  - disponibilidad = trabajando ÷ (trabajando + falla);
  - rendimiento × calidad = horas a velocidad nominal de esos envases ÷ horas trabajando.

  El modelo no separa envases malos, así que rendimiento y calidad salen juntos.
- **Takt.** Tiempo promedio entre lotes que entran a la recepción U111.
- **Throughput.** Yogurt terminado al día ÷ 24 h.
- **Tiempo del lote de fresa.** Se mide de la entrada a U111 hasta la salida de su última caja de la cámara U411, en pasos de 15 min y sin la primera semana. Da más que el VSM porque suma las esperas por fermentador libre y por llenadora.

### Desglose del tiempo de un lote de fresa (h)

| Etapa | Hoy · VSM | Hoy · Tecnomatix | Propuesta · VSM | Propuesta · Tecnomatix |
|---|---:|---:|---:|---:|
| Recepción, pasteurización, silos y formulación | 9,0 | 9,1 | 9,0 | 9,1 |
| Tratamiento y espera de fermentador libre | 1,2 | 1,9 | 1,2 | 1,7 |
| Fermentación | 8,5 | 8,5 | 8,5 | 8,5 |
| Ruptura y enfriamiento | 1,1 | 1,1 | 1,1 | 1,1 |
| Espera en el pulmón | 0,0 | 1,7 | 0,0 | 1,2 |
| Envasado y paletizado | 3,6 | 6,5 | 1,8 | 3,4 |
| Cámara a 2–4 °C | 12,0 | 12,0 | 12,0 | 12,0 |
| **Total** | **35,4** | **40,7** | **33,6** | **36,8** |

Las etapas de proceso dan igual que el VSM. La diferencia son esperas que el VSM no suma: el lote fermentado espera en el pulmón a que la llenadora termine el lote anterior, y la llenadora de vasos alterna los lotes de fresa con los de natural, así que la última caja sale después.

```
python medir_kpi.py
```
