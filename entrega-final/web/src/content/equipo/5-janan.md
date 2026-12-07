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

Como líder de instrumentación y software, mi aporte fue convertir el trabajo técnico del equipo en información útil para decidir. Empecé por la base: creé el repositorio en GitHub, con una estructura por módulos y reglas de trabajo para que los cinco integrantes subieran su parte sobre una misma fuente. Sobre ese repositorio construí esta página, que reúne y publica el avance del proyecto. Después modelé la línea de yogurts en Tecnomatix Plant Simulation, con su mapa de flujo de valor, su distribución en planta y su diagrama de espagueti, como respaldo de la propuesta. Con la planta ya modelada, desarrollé el portal ERP · MES, que integra el ERP de Lácteos Altos de Teusacá con el MES de Mekvra: cada dato de la planta se registra una sola vez y llega al ERP sin transcripción, con trazabilidad de cada lote desde la recepción de la leche, control de calidad, mantenimiento y accesos por rol. Finalmente, en la entrega final integré al portal el gemelo digital del equipo —la escena de NX con su PLC, el robot en RobotStudio, el SCADA y los modelos de Simulink—, leído en tiempo real por MQTT, y añadí el registro de las sesiones de operación, cuyos paros pasan directamente al MES.

#### Lo que aprendí

Aprendí a diseñar la comunicación entre el piso de planta y la gestión. En el gemelo digital, cada máquina publica su estado por MQTT y el MES debe distinguir entre un estado y un evento: un mensaje retenido del broker describe cómo estaba la línea, no algo que acaba de ocurrir, y tratarlo como evento habría registrado paros que nunca sucedieron. Por la misma razón, el MES vigila el silencio del PLC: si en quince segundos no llega ninguna señal, la línea se reporta sin comunicación en lugar de mostrarse como detenida.

En el portal aprendí que la seguridad de los datos se define en la base de datos y no en la pantalla: cada operario, supervisor o cliente solo puede leer y escribir las filas que le corresponden, aunque intente acceder a ellas por otro camino.

Y con Tecnomatix aprendí que la capacidad de una línea no se calcula con tiempos de ciclo promedio. La llenadora de vasos parecía holgada en el papel, pero al modelar las limpiezas CIP, los cambios de formato y las fallas resultó ocupada el 84,5 % del día: ahí estaba la restricción que la propuesta debía resolver.

#### Lo difícil

El alcance se redefinió varias veces, de tres líneas de producto a la línea de yogurts, y cada ajuste exigió actualizar modelos, documentos y página para que todas las cifras siguieran siendo coherentes. Integrar cinco computadores obligó a usar un broker MQTT público, porque la red de la universidad bloquea el puerto estándar del protocolo, y un error de versionamiento eliminó parte del historial del repositorio, que se restauró por completo.

Me habría gustado participar directamente en la escena de NX o en la programación del robot, pero mi computador no tenía la capacidad de procesamiento que esas herramientas requieren. Asumí entonces la integración de esos sistemas con el MES, de modo que el trabajo de mis compañeros quedara conectado con la gestión de la planta.

#### La inteligencia artificial

Utilicé la inteligencia artificial como apoyo en la programación del portal y de la página, en la automatización del modelo de Tecnomatix y en la revisión de documentos. Su mayor aporte fue ofrecer una segunda perspectiva: cuestionar una cifra, sugerir alternativas de diseño y detectar errores con rapidez. También identifiqué su principal limitación: en ocasiones propuso explicaciones plausibles que no estaban respaldadas por la ingeniería. Por eso establecimos una regla de validación: toda cifra y toda explicación publicada se contrasta con los documentos técnicos del equipo, y cada pantalla se verifica antes de publicarse. El criterio y las decisiones fueron siempre del equipo.

#### Lo que recomiendo

Definir desde el inicio el alcance y el contrato de datos entre los sistemas, trabajar sobre un único repositorio con reglas claras, publicar solo cifras calculadas y respaldadas, e integrar los sistemas desde etapas tempranas, aunque sea en versiones sencillas. Y verificar desde el comienzo que cada integrante cuente con el equipo de cómputo que exigen sus herramientas.
