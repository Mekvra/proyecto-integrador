# Celda robotizada

Celda de paletizado U341 de la línea de yogurts: un robot ABB IRB 660 estiba en su palé las cajas de vasos, botellas y potes.

## Plano de la celda

| Archivo | Contenido |
|:--|:--|
| [`layout/Layout_celda_plano.pdf`](layout/Layout_celda_plano.pdf) | Plano en planta a escala 1:50, con cotas en milímetros, leyenda y tabla de elementos. |
| [`layout/Celda_vista_RobotStudio.jpg`](layout/Celda_vista_RobotStudio.jpg) | La misma celda modelada en RobotStudio. |

| Elemento | Medidas (mm) |
|:--|:--|
| Cercado perimetral | 8360 × 8360 |
| Estiba de vasos | 2600 × 3200 |
| Estiba de potes | 2600 × 3200 |
| Estiba de botellas | 3300 × 2600 |
| Puertas rápidas enrollables (×3) | 2640 × 465 |
| Puerta de personal | 1060 |
| Entradas de cajas (×3) | 660 × 900, separadas 1200 |
| Puesto del operador | 1560 × 1100 |
| Controlador IRC5 | ≈ 680 × 640 |

Las cajas entran por tres transportadores (E1, E2 y E3); cada palé completo sale por su puerta rápida. El operador trabaja fuera del cercado, junto al controlador IRC5, y entra solo por la puerta de personal.

## Peligros y mitigaciones

[`seguridad/Peligros_y_mitigaciones_celda_paletizado.pdf`](seguridad/Peligros_y_mitigaciones_celda_paletizado.pdf): los 19 peligros significativos de la celda (R1 a R19), ordenados según la Tabla A.1 (Anexo A) de la UNE-EN ISO 10218-1:2011. Para cada uno: el riesgo en esta celda con su nivel inicial, la mitigación según la norma y lo que hace o falta en el programa en RAPID y en RobotStudio.

En la página se puede ver en Gemelo digital, en la sección del robot ABB.
