# Estado financiero y cotización

En esta carpeta se encuentran los dos libros de Excel con los cuales se sustenta la parte económica de la propuesta final, en donde el primero describe cómo está la empresa hoy y qué tanto mejora con el proyecto, mientras que el segundo calcula cuánto le cuesta a Mekvra hacer la automatización y a qué precio se le cotiza al cliente.

| Archivo | Para qué sirve |
|---|---|
| [`Estado_financiero_Lacteos_Altos_de_Teusaca.xlsx`](Estado_financiero_Lacteos_Altos_de_Teusaca.xlsx) | Estado financiero de la planta en el año base (2025), márgenes por línea y evaluación del proyecto de mejora (VPN, TIR, payback). |
| [`Cotizacion_Mekvra_Lacteos_Altos_de_Teusaca.xlsx`](Cotizacion_Mekvra_Lacteos_Altos_de_Teusaca.xlsx) | Modelo interno de costeo de Mekvra (personal, servicios, licencias y equipos) y la propuesta económica que se le entrega al cliente. |

## 2. Estado financiero de Lácteos Altos de Teusacá

Este libro se lee en orden, de izquierda a derecha, dado que cada hoja toma los datos de la anterior.

### 2.1 Base de producción

Es la hoja de supuestos, en donde están todos los datos de entrada de la empresa, tales como:

- Año base 2025 con 312 días operativos.
- Acopio de 160.000 L de leche al día a 2.289 COP/L, lo cual da 49,92 millones de litros al año y un costo de leche de 114.267 MCOP.
- Tasa de impuestos del 35 %, gastos financieros de 4.500 MCOP, depreciación de 7.000 MCOP y CAPEX de 10.090 MCOP.
- 180 trabajadores operativos y 50 administrativos, con su costo mensual por persona.
- Los presupuestos operativos de cada rubro (ingredientes, empaques, energía, mantenimiento, distribución, mercadeo y administración).

### 2.2 OPEX

Agrupa los costos de operación del año en dos bloques:

- **Costo de producción de caja:** leche, ingredientes, empaques, energía, otros insumos, nómina operativa y mantenimiento, el cual suma 223.597 MCOP.
- **Gastos administrativos y comerciales:** distribución, mercadeo, nómina administrativa y administración, los cuales suman 50.213 MCOP.

Siendo así, el **OPEX de caja total es de 273.811 MCOP al año**.

### 2.3 CAPEX

Se divide en dos tablas, la primera es la inversión anual en equipos (10.090 MCOP), mientras que la segunda muestra los activos depreciables (70.000 MCOP) con su vida útil, de donde sale la depreciación anual de 7.000 MCOP.

### 2.4 Detalle de líneas

Muestra cómo se reparte la leche entre las líneas de producción y cuántos ingresos genera cada una, en donde se puede ver que los **yogurts son la línea más importante**, dado que con el 37 % de la leche generan el 59 % de los ingresos (185.604 MCOP de 312.856 MCOP). En la parte inferior se presenta el detalle por presentación (fresa, natural, griego, quesos, leches, crema y suero) con su producción diaria, anual y su precio.

### 2.5 Estado gerencial de la línea de yogurts

Es el estado de resultados solo de la línea de yogurts, separado por sabor (fresa, natural y griego), en donde se pasa de las ventas al margen de contribución y de ahí al EBITDA y al resultado operativo de la línea. A la derecha están los parámetros de la línea, tales como lotes por semana, trabajadores directos y depreciación asignada.

Se observa que la línea de yogurts tiene un **EBITDA de 31.335 MCOP (16,9 %)**, en donde el griego es el de menor margen (2,6 %) mientras que el natural es el más rentable (22,1 %).

### 2.6 Margen por línea

Compara el EBITDA de todas las líneas de la empresa repartiendo cada costo según unos supuestos que están al final de la hoja (por ejemplo, qué porcentaje de ingredientes o nómina va a quesos). Tiene una fila de control, la cual verifica que la suma de las líneas dé el mismo EBITDA del estado financiero (39.046 MCOP), con el fin de que el reparto no se invente ni se pierda dinero.

| Línea | Margen EBITDA |
|---|---|
| Yogures | 16,9 % |
| Quesos | 1,7 % |
| Leche UHT | 5,4 % |
| Crema y suero | 24,5 % |
| **Total empresa** | **12,5 %** |

### 2.7 Estado financiero

Es el resumen de toda la empresa, en donde se encuentra el estado de resultados, el flujo de caja y los indicadores financieros:

- Ingresos netos de 312.856 MCOP, EBITDA de 39.046 MCOP y utilidad neta de 17.905 MCOP.
- Flujo de caja libre de 10.815 MCOP.


### 2.8 Propuesta de mejora

En esta sección se evalúa el proyecto de automatización, que parte de que la línea de yogurts pasa de 59.961 L/día a 89.187 L/día, es decir, un aumento del 48,7 % en la leche que se procesa. A partir de ello se calcula:

- Los ingresos nuevos por yogur y los costos variables incrementales (leche, ingredientes, empaques, energía, distribución y merma).
- El OPEX fijo que agrega el proyecto (calibración, repuestos y capacitación), el cual es de 764 MCOP al año.
- El flujo de caja a 10 años, en donde el volumen nuevo entra de forma gradual (60 % el año 1, 85 % el año 2 y 100 % desde el año 3) y en el año 10 se suma el valor de salvamento.

Los supuestos del flujo son una tasa de descuento real del 12 %, impuesto de renta del 35 %, capital de trabajo del 10 % de las ventas nuevas y un salvamento del 10 % de la inversión, en donde los resultados son:

| Indicador | Valor |
|---|---|
| Inversión | 12.306 MCOP |
| Payback | 2,5 años |
| VPN | 35.044 MCOP |
| TIR | 49,2 % |
| ROI | 6,6 veces |
| Beneficio / costo | 3,8 veces |

## 3. Base de cotización de Mekvra

### 3.1 Cálculos internos

Es la hoja de trabajo interna de la empresa, dividida en cinco bloques:

1. **Costo laboral y hora productiva:** para cada rol del equipo se calcula el costo hora a partir del salario, las cargas de la empresa (39 %), las horas productivas al mes y el margen de utilidad, además de ello se incluyen los subcontratos (área legal, especialistas y técnicos de montaje).
2. **Costeo de servicios:** en esta tabla es que se organiza la distribucion de trabajo del equipo en cada etapa del proyecto. 
3. **Licencias de software:** Plant Simulation, Factory I/O, AutoCAD, Studio 5000, Microsoft 365, NX, MATLAB y RobotStudio, cada una con su costo, tasa de cambio y duración frente a los 4 meses del proyecto.
4. **Costeo de equipos:** se hace un desgloce de los equipos necesarios para la ejecucion del proyecto, en el cual se tomaron consideraciones como el tipo de compra si es nacional o internacional, en el cual, para el ultimo caso se consulto mediante la DIAN las tarifas arancelarias aplicadados para estos productos y tambien los costes atribuidos a los fletes, transporte, polizas y tarifas aduaneras.
5. **Resumen interno y precio final:** junta servicios y equipos y calcula el IVA, la contingencia y el margen bruto.

### 3.2 Resumen cliente

Es la propuesta económica que sí se le entrega al cliente, donde solo aparecen los ítems con su precio antes de IVA, sin mostrar costos ni márgenes internos; el costo de las licencias va incluido dentro del ítem de ingeniería.

| Ítem | Subtotal antes de IVA (COP) |
|---|---|
| Diagnóstico y levantamiento | 54.768.278 |
| Ingeniería conceptual, básica y de detalle | 169.716.661 |
| Programación PLC/HMI/SCADA | 127.277.750 |
| Gestión y coordinación | 239.487.634 |
| Instalación y puesta en marcha | 1.250.528.573 |
| Equipos e instrumentación | 7.807.546.092 |
| Soporte posventa (opcional) | 23.936.575 |
| **Subtotal antes de IVA** | **9.673.261.563** |
| Contingencia | 795.127.012 |
| IVA estimado | 1.837.919.697 |
| **Total cotización** | **12.306.308.272** |

