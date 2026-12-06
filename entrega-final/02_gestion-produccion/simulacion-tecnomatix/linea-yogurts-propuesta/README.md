# Línea de yogurts con la propuesta · Tecnomatix

Modelo de Plant Simulation 2404 de la línea de yogurts con la **propuesta de automatización** de diciembre de 2026. Parte del modelo de hoy ([`../linea-yogurts-hoy`](../linea-yogurts-hoy)) y cambia solo lo que cambia la propuesta, para que la diferencia entre los dos escenarios se deba únicamente a ella.

| Qué cambia | Hoy | Con la propuesta |
|:--|:--|:--|
| Programa | 35 lotes por semana (13 fresa, 13 natural, 9 griego) | 52 lotes por semana (18 fresa, 20 natural, 14 griego) |
| U311 llenadora de vasos | Lineal, 12.000 vasos/h de 150 g y 10.000 de 200 g | Rotativa R-LINE, 21.600 y 18.000 vasos/h |
| OEE de U311 | 0,90 × 0,80 × 0,97 = 69,8 % | 0,925 × 0,883 × 0,98 = 80,0 % |
| U321 encajonadora de vasos | Al ritmo de la llenadora lineal | Al ritmo de la R-LINE |
| U341 paletizado | A mano, 150 s por tanda | Robot IRB 660, 942 cajas/h de diseño (72.5 s por tanda de ≈ 19 cajas) |

Lo demás queda igual: fermentadores, U312, U313, tiempos de proceso, fallas y las 3,5 h diarias de CIP y relevos de las llenadoras.

## Capturas

![Vista general 3D con la propuesta](capturas/propuesta-3d-general.png)

![Celda robotizada de paletizado en U341](capturas/propuesta-3d-celda-robotizada.png)

![Tablero 2D del modelo con la propuesta](capturas/propuesta-2d.png)

## Resultados (12 semanas, 72 días de producción)

| Indicador | Hoy | Propuesta (cálculo) | Propuesta (simulación) |
|:--|--:|--:|--:|
| Leche cruda a yogurts | 59.253 L/día | 89.187 L/día | 88.189 L/día |
| Yogurt terminado | 55.657 kg/día | 82.431 kg/día | 81.499 kg/día |
| Cajas por día | 8.920 | 13.313 | 13.000 |
| Estibas de 42 cajas | 212 | — | 310 |
| Uso del día U311 | 83,3 % | 63,6 % | 62,6 % |
| Uso del día U312 | 63,9 % | 79,6 % | 84,0 % |
| Uso del día U313 | 43,8 % | 56,6 % | 59,6 % |
| Fermentadores | 51,2 % | 77,3 % | 76,0 % |
| Robot IRB 660, en las 20,5 h de envasado | — | 68,9 % | 67,9 % |
| Cajas por hora al robot | — | 649 | 634 |

La simulación queda alrededor de 1 % por debajo del cálculo en volumen, igual que el escenario de hoy, porque al cortar las doce semanas quedan lotes a medio hacer. La diferencia que importa es **U312**: con 38 lotes semanales de fresa y natural, sus 1,5 h de cambios de formato y sus fallas la llevan al 84 % del día, justo debajo del techo de operación de 85 %. Con la propuesta, la llenadora de botellas pasa a ser el equipo más cargado de la línea.

| Archivo | Qué es |
|:--|:--|
| `linea_yogurts_propuesta_12_semanas.spp` | Modelo con resultados; la escena 3D incluye la R-LINE en U311 y la celda robotizada en U341 |
| `resultados_propuesta.json` | Todas las cifras de la corrida |
| `ajustar_propuesta.py` | Aplica los cambios sobre el modelo de hoy y corre las 12 semanas |
| `decorar_propuesta.py` | Dibuja la escena 3D de la propuesta: carrusel de la R-LINE y celda robotizada (robot, puntos de toma, estibas, cerramiento y cortinas de luz) |
| `capturas/` | Capturas de Plant Simulation: vista general 3D, celda robotizada y tablero 2D |
| `a_web.py` | Pasa los resultados a la gráfica de la página (`web/src/data/uso-yogurt-propuesta.json`) |
