# Línea de yogurts hoy · Tecnomatix

Modelo de Plant Simulation 2404 de la línea de yogurts en su **estado actual** (llenadora de vasos de hoy y paletizado manual), ajustado a las cifras «Hoy» de la guía técnica del 1 de diciembre de 2026. Trae su escena 3D y las 12 semanas (72 días de producción) ya corridas: al abrirlo, las estadísticas de cada equipo muestran los resultados.

| Archivo | Qué es |
|:--|:--|
| `linea_yogurts_hoy_12_semanas.spp` | Modelo con escena 3D y resultados |
| `resultados_hoy.json` | Todas las cifras de la corrida |
| `ajustar_hoy.py` | Aplica los ajustes sobre el modelo 3D de la primera entrega y ejecuta la simulación de 12 semanas |

## Resultados frente a la guía

| Dato | Guía (Hoy) | Simulación |
|:--|--:|--:|
| Leche cruda a yogurts | 59.963 L/día | 59.253 L/día |
| Lotes por día | 5,83 | 5,76 |
| Yogurt producido | 56.362 kg/día | 55.657 kg/día |
| Cajas por día | 9.132 | 8.920 |
| Estibas de 42 cajas | 217 | 212 |
| Uso del día U311 vasos | 84,5 % | 83,3 % |
| Uso del día U312 botellas | 64,1 % | 63,9 % |
| Uso del día U313 griego | 43,6 % | 43,8 % |
| Ocupación de los fermentadores | 52 % | 51 % |

La simulación queda entre 1 y 2,5 % por debajo en volumen porque al cortar las 12 semanas quedan lotes en proceso. El cuello de botella es la llenadora de vasos U311, y el paletizado manual U341 trabaja el 82 % del tiempo. Uso del día = (tiempo ocupado + 3,5 h de CIP, arranque y relevos + cambios de formato) ÷ 24 h, como lo define la guía.

## Qué se corrigió frente al modelo de la primera entrega

- **Fermentadores:** 8,1–9,0 h por lote con llenado, vaciado y CIP. El modelo anterior usaba 7,45 h porque no contaba el llenado, y daba 45 % de ocupación.
- **Cambios de formato:** U311 y U313 no tienen; U312 tiene 1,5 h al día, que entran en su tiempo disponible igual que el CIP. El modelo anterior ponía 0,75 h en cada cambio de producto en las tres llenadoras, y daba U311 al 88 %.
- **Resultados** en leche cruda, kg de yogurt, cajas y estibas, como la guía.

Lo demás ya coincidía: 35 lotes por semana (13 de fresa, 13 de natural y 9 de griego), un lote cada 4,11 h, velocidades de hoy (U311 12.000 vasos/h de 150 g y 10.000 de 200 g, U312 4.000 y 2.500, U313 6.000 y 2.400), OEE 69,8 % (0,90 × 0,80 × 0,97) y el reparto de cada lote entre sus siete presentaciones.

## Cómo se regenera

`python ajustar_hoy.py` abre el modelo 3D de la primera entrega (`linea_yogurts_resultados_12_semanas.spp`, que está en el Drive; se pone en `primera-entrega/02_gestion-produccion/simulacion-tecnomatix/linea-yogures/`), le aplica los ajustes, lo corre y guarda este modelo aquí. No modifica el archivo de origen.
