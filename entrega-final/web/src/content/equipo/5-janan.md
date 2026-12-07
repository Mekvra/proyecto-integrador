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

Como líder de instrumentación y software, mi tarea fue que el trabajo de todos tuviera dónde vivir, cómo verse y cómo conversar entre sí. Monté y mantuve el repositorio del proyecto, construí esta página y desarrollé el portal ERP · MES: el ERP de Lácteos Altos de Teusacá y el MES de Mekvra unidos según ISA-95, con un acceso distinto para cada rol de la planta, trazabilidad de lotes, calidad, mantenimiento y la hoja de vida de cada máquina. Modelé la línea de yogurts en Tecnomatix Plant Simulation, con su mapa de flujo de valor, su distribución en planta y su diagrama de espagueti, y en la entrega final llevé al portal el gemelo digital del equipo: la escena de NX con su PLC, el robot de RobotStudio, el SCADA y los modelos de Simulink, leídos en vivo por MQTT, con un registro de cada sesión de operación que entrega sus paros al MES.

#### Lo que aprendí

Aprendí que ISA-95 no es el dibujo de una pirámide, sino una decisión sobre dónde nace cada dato y quién lo necesita: el valor está en que una cifra se registre una sola vez y llegue, sin que nadie la copie, a quien debe usarla. La simulación me enseñó a desconfiar de los promedios; el cuello de botella de la línea solo apareció en la llenadora de vasos cuando incluimos las limpiezas, los cambios de formato y las fallas. Y comprendí que integrar sistemas es, ante todo, ponerse de acuerdo: un tópico mal escrito detiene la línea tanto como una máquina dañada.

#### Lo difícil

El alcance cambió varias veces, de tres líneas con quesos y kéfir a la línea de yogurts, y con él las cifras de capacidad; cada ajuste obligaba a rehacer modelos, documentos y página para que todo siguiera diciendo lo mismo. Coordinar cinco frentes que corren en computadores distintos exigió un broker público, porque la red de la universidad bloquea el puerto habitual de MQTT, y un error de versionamiento nos hizo perder parte del historial del repositorio, que logramos restaurar por completo.

Me quedó una deuda personal: me habría gustado trabajar de lleno en la escena de NX o en la celda del robot, que son el corazón del gemelo digital, pero mi computador no tenía la capacidad para correrlas con soltura. Decidí entonces poner mi esfuerzo donde podía aportar más al equipo —la integración, los datos y la forma de mostrarlos— y acompañar esos frentes desde allí, leyendo cada señal que publicaban para que el trabajo de mis compañeros se viera completo.

#### La inteligencia artificial

La inteligencia artificial fue para mí una herramienta de apoyo y una segunda mirada, no un atajo. Me ayudó a programar el portal y la página, a automatizar el modelo de Tecnomatix y a ordenar ideas, y sobre todo a mirar los problemas desde otro ángulo: a cuestionar una cifra, a proponer una alternativa de diseño o a encontrar un error que yo no veía. También aprendí sus límites: más de una vez propuso explicaciones razonables que no estaban en los documentos de ingeniería, como causas del OEE que nadie había medido. Por eso adoptamos una regla: cada número y cada explicación que se publica se contrasta con los documentos técnicos del equipo, y cada pantalla se prueba antes de salir. Las decisiones y la responsabilidad siguieron siendo nuestras.

#### Lo que recomiendo

Acordar desde el inicio el alcance y el contrato de datos entre los sistemas; trabajar sobre un único repositorio con reglas claras; no publicar un número que no esté calculado ni una explicación que no esté respaldada, y conectar las piezas pronto, aunque sean sencillas, en lugar de esperar a tenerlas perfectas. Y, si es posible, asegurar desde el comienzo que cada integrante cuente con el equipo de cómputo que su parte exige.
