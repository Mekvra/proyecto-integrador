---
numero: 5
nombre: Janan Libardo Carreño Riaño
rol: Líder de instrumentación y software
github: JananLC
foto: janan.webp
sigla: CTO
tareas:
  - Repositorio en GitHub, página web y MES de la planta
  - "Modelo físico ISA-88: áreas, celdas y unidades"
  - "Operaciones de manufactura ISA-95: producción, calidad y mantenimiento"
  - HMI/SCADA y gemelo digital en Tecnomatix Plant Simulation
  - Aprueba la calidad del entregable final y la sustentación
---

#### Lo que hice

Como líder de instrumentación y software tuve a cargo la integración de la información del proyecto. Administré el repositorio en GitHub, desarrollé la página web y construí el portal ERP · MES: el ERP de Lácteos Altos de Teusacá y el MES de Mekvra integrados según ISA-95, con accesos por rol, trazabilidad de lotes desde la recepción de la leche, control de calidad, mantenimiento y hoja de vida de cada máquina. Modelé la línea de yogurts en Tecnomatix Plant Simulation, con su mapa de flujo de valor, su distribución en planta y su diagrama de espagueti. En la entrega final integré al portal el gemelo digital del equipo: la escena de NX con su PLC, el robot en RobotStudio, el SCADA y los modelos de Simulink, leídos en tiempo real por MQTT, junto con el registro de las sesiones de operación, cuyos paros pasan al MES.

#### Lo que aprendí

ISA-95 me enseñó a definir con precisión dónde se origina cada dato y qué nivel lo utiliza; su valor práctico está en que una cifra se registre una sola vez y llegue a quien la necesita sin transcribirse. La simulación me mostró que los promedios ocultan las restricciones: el cuello de botella de la llenadora de vasos solo apareció al incluir limpiezas, cambios de formato y fallas. Y la integración me enseñó que el acuerdo sobre los datos entre los integrantes es tan determinante como el funcionamiento de cada sistema.

#### Lo difícil

El alcance se redefinió varias veces, de tres líneas de producto a la línea de yogurts, y cada cambio exigió actualizar modelos, documentos y página para mantener la coherencia de las cifras. La comunicación entre cinco computadores requirió un broker MQTT público, porque la red de la universidad bloquea el puerto estándar del protocolo. Un error de versionamiento eliminó parte del historial del repositorio, que se restauró por completo.

Me habría gustado participar directamente en el modelado de la escena de NX o en la programación del robot, pero mi computador no tenía la capacidad de procesamiento que exigen esas herramientas. Por eso concentré mi aporte en la integración de esos sistemas con el MES y en la presentación de sus resultados.

#### La inteligencia artificial

Utilicé la inteligencia artificial como herramienta de apoyo en la programación del portal y de la página, en la automatización del modelo de Tecnomatix y en la revisión de documentos. Su principal aporte fue ofrecer otra perspectiva sobre los problemas: cuestionar una cifra, sugerir alternativas de diseño y detectar errores. También evidencié sus limitaciones: en ocasiones propuso explicaciones plausibles que no estaban respaldadas por los documentos de ingeniería, como causas del OEE que no se habían medido. Por esa razón, cada cifra y cada explicación publicada se contrastó con los documentos técnicos del equipo, y cada pantalla se verificó antes de publicarse. Las decisiones técnicas fueron siempre del equipo.

#### Lo que recomiendo

Definir desde el inicio el alcance y el contrato de datos entre sistemas, trabajar sobre un único repositorio con reglas claras, publicar solo cifras calculadas y respaldadas, e integrar los sistemas desde etapas tempranas. También conviene verificar desde el comienzo que cada integrante disponga del equipo de cómputo que requieren sus herramientas.
