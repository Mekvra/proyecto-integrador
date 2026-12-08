---
titulo: Lo que aprendimos construyendo.
resumen: Reflexiones del equipo sobre la gestión del proyecto y el trabajo colaborativo, y reflexiones individuales sobre aprendizajes, dificultades, logros y recomendaciones.
---

#### Gestión del proyecto

El proyecto se organizó por frentes, con un responsable para cada uno: Libardo, la instrumentación y el software; Pablo, la ingeniería; Luis, la automatización; Daniel, la gerencia, el desarrollo y las finanzas; y David, la gestión y la administración. David elaboró el EDT junto con Daniel y el cronograma, y llevó las actas y el seguimiento de las reuniones semanales.

El cambio de alcance fue lo que más complicó el trabajo. El kéfir se reemplazó por leche UHT, y el cambio obligó a rehacer modelos y documentos, en su mayoría de ISA-88. La lección que deja es que el alcance debe decidirse en conjunto antes de empezar a modelar.

La capacidad de adaptación se puso a prueba con imprevistos técnicos. La red de la universidad bloqueaba el puerto que usaba uno de los portátiles, y el equipo tardó en identificar la causa porque la atribuía al desarrollo de los computadores. Solo una consulta a la IA permitió encontrarla. Como lección, se propone probar la integración desde el inicio y en la misma red donde se presentará el proyecto.

Los equipos también condicionaron el trabajo. Un error en una simulación grande de NX puede trabar el computador, y reiniciarlo puede hacer perder horas de trabajo. El gemelo digital se repartió entre cinco computadores, y un procesador escaso condiciona el reparto de tareas y el alcance de cada actividad.

Una reflexión recomienda acudir a las ayudas del equipo docente, porque ofrecen una mirada distinta al problema.

Al inicio fue difícil relacionar todos los componentes del proyecto. Definir en grupo cada aspecto de la empresa láctea resultó, en algunos momentos, tedioso, pero al final se logró una buena relación entre la empresa integradora y la empresa láctea de la que se partió.

Varias reflexiones llegan a una misma conclusión: una automatización no basta con que funcione. Debe poder planearse, pagarse y ser rentable para el cliente, y debe funcionar más allá de las condiciones correctas. Para eso, la planta tiene que hablar el mismo idioma. A veces el cuello de botella no es físico, sino un registro que no llega a tiempo a quien decide. En la simulación en Tecnomatix, la llenadora de vasos funcionaba el 84,5 % de la jornada, pero esa cifra solo cobró sentido al simular fallas reales y cambios de formato.

#### Trabajo colaborativo

Los roles se complementaron por frente, y cada integrante entregó una parte concreta. David hizo la celda robotizada con el robot ABB IRB 660, la programación paramétrica en RAPID y el enlace del robot con el gemelo digital por MQTT. Luis hizo el modelo ISA-88 y las recetas maestras, programó las fases del PLC y simuló la línea continua en Simulink. Pablo se encargó de la arquitectura de comunicaciones y de los tags de la maquinaria, los sensores y los actuadores, y desarrolló el gemelo digital en NX conectado por OPC con el PLC. Libardo se encargó del repositorio, la página web, el MES de la planta y la simulación en Tecnomatix. Daniel trabajó en el presupuesto, los costos y la parte financiera. Varios de estos entregables dependían unos de otros, como la integración de los sistemas en el portal ERP y MES.

La coordinación recayó en buena parte sobre una sola persona, que repartía tareas y juntaba el trabajo de cada integrante para que encajara con el de los demás. En un proyecto donde cada parte depende de otra, una entrega atrasada frena a todo el equipo. Por eso se propone revisar el trabajo de todos antes de cada entrega, y no solo el propio.

Integrar los frentes exigió estudiar a fondo las áreas de los demás. Las decisiones se tomaron en conjunto, pero para entender la mejora integral hizo falta comprender procesos que no eran del propio frente.

La comunicación entre sistemas concentró varios de los problemas. Se propuso definir antes del desarrollo los tags, los tópicos de MQTT y quién publica o escucha cada uno, y acordar desde el inicio el contrato de datos entre sistemas, porque la unión entre OT e IT no puede quedar al azar.

Hubo desacuerdos sobre las cifras financieras de la entrega intermedia, y en la final el trabajo fluyó cuando cada cifra se contrastó con la guía técnica y las recetas. Las reflexiones coinciden en que cada cifra debe tener una sola fuente conocida, y una de ellas añade que conviene guardar respaldos antes de cada cambio.

El compromiso exigido fue alto. Un integrante considera que el proyecto pidió más dedicación que otros trabajos grupales de la carrera, y otro reconoce que no pudo dedicarle todo el tiempo que hubiera querido. Varias reflexiones coinciden en que el proyecto se acercó al ejercicio profesional de la ingeniería, y una de ellas considera que la experiencia vale la pena replicarse en otras industrias.
