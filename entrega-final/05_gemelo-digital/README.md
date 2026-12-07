# Gemelo digital

## Modelos de Simulink

Planos de los modelos de Simulink del tronco común y de la fermentación. Cada plano trae el diagrama del modelo, sus gráficas y la tabla de resultados de la simulación.

| Archivo | Modelo | Qué muestra |
|:--|:--|:--|
| [`simulink/Plano_tronco_comun.pdf`](simulink/Plano_tronco_comun.pdf) | `Tronco_comun_U122.slx` | Pasteurizador U122 con el lazo PID TIC-1212, el tubo de retención de 15 s y el desvío FDV-1212; 24 h en continuo con recepción de 190.000 L al día. |
| [`simulink/Plano_yogur_YN.pdf`](simulink/Plano_yogur_YN.pdf) | `Yogur_YN.slx` | Fermentación del yogurt natural: incubación a 43 °C, corte a pH 4,50 y enfriamiento; 10 h. |
| [`simulink/Plano_yogur_YG.pdf`](simulink/Plano_yogur_YG.pdf) | `Yogur_YG.slx` | Fermentación del yogurt griego: corte a pH 4,55, separación U216 y enfriamiento a 12,5 °C; 10 h. |
| [`simulink/Plano_yogur_YF.pdf`](simulink/Plano_yogur_YF.pdf) | `Yogur_YF.slx` | Fermentación del yogurt con fresa: corte a pH 4,50 y enfriamiento; 10 h. |

Los modelos publican sus variables por MQTT (`MEVKRA/TRONCO/variables` y los temas de cada yogurt) y el portal ERP · MES las muestra en el gemelo. En la página se pueden ver en Automatización.
