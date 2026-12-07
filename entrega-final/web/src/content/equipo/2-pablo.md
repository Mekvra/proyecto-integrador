---
numero: 2
nombre: Pablo de Jesús Arcila Mora
rol: Líder de ingeniería
github: Kreiop
foto: pablo.webp
sigla: Arquitectura
tareas:
  - Modelo de proceso y modelo procedimental ISA-88
  - Maquinaria, sensores y actuadores con tags ANSI/ISA-5.1
  - Modelo ISA-95 por niveles, del 0 al 4
  - "Arquitectura de comunicaciones: EtherNet/IP, HART, IO-Link, OPC UA"
  - HMI/SCADA del gemelo digital, alcance y riesgos
---

#### Proceso de aprendizaje

El proyecto fue enriquecedor para mí en la medida en que me permitió pensar sobre un problema cercano al campo en el que me quiero desempeñar como ingeniero una vez termine mi carrera: la automatización. Considero que el enfoque de la materia es idóneo para fortalecer las capacidades y aptitudes que he desarrollado a lo largo de la carrera, porque me permitió conocer cómo se manejan las cosas en la industria real. Me parece de lo más importante que el curso no solo abordó la parte técnica, sino también la económica, la de planificación y la de gestión de un proyecto, aspectos que rara vez se tienen en cuenta o se priorizan al proponer un proyecto en el ámbito académico. Aprender, entender y desarrollar elementos como la estructura de desglose del trabajo, el cronograma, el presupuesto y la evaluación económica me hizo ver que a una propuesta de automatización no le basta con funcionar: también tiene que poder planearse, pagarse y, sobre todo, ser rentable, de manera que resulte atractiva para el cliente y le convenga más que invertir su dinero en otro frente. Así mismo, aprendí a calcular e interpretar indicadores como el OEE, el takt time, el throughput y la capacidad de cada máquina para encontrar el cuello de botella.

A lo que más dediqué tiempo fue a la construcción del gemelo digital en Siemens NX. Armar la línea completa con sus bandas, la llenadora, la encajonadora, las cerradoras y el robot, darle físicas a cada objeto, ubicar sensores y actuadores y conectarlo por OPC con el PLC me obligó a entender cómo se comporta de verdad una caja en una banda, y cómo representar en el software una interacción que en el mundo real se ve muy sencilla, pero que al simularla se vuelve demasiado compleja. Tuve que aceptar que es muy difícil obligar al programa a tener una representación uno a uno con la realidad, y tomar decisiones como hacer desaparecer una caja y que reapareciera más adelante, solo porque al tocar una esquina salía volando; o casos en que una secuencia que en el papel parecía correcta fallaba al simularla. Fue un trabajo de muchas horas de prueba y error, en el que tuve que medir, corregir y volver a probar hasta que la línea produjo como se esperaba. Además, me permitió pulir lo que ya había aprendido en los cursos de servomecanismos y de SCADA, sobre todo la programación en Studio 5000 y el uso de Node-RED, ahora en un sistema mucho más grande y con varias partes comunicándose entre sí.

En cuanto al trabajo en equipo, me tocó buena parte de la coordinación del grupo: repartir tareas, en algunas ocasiones juntar lo que cada uno iba haciendo, estar pendiente de que todo encajara y apoyar la mayoría de actividades y la resolución de problemas técnicos.

#### Lo que recomiendo

Lo primero que recomendaría es ser estrictos con los tiempos y con los acuerdos que se hacen con los compañeros desde el inicio. En un proyecto donde cada parte depende de otra, una entrega que se atrasa frena a todo el equipo; por eso vale la pena dejar por escrito quién entrega qué y para cuándo, y acordar también qué pasa si alguien no cumple, para que las consecuencias no se discutan cuando ya es tarde. Considero demasiado importante, por la experiencia reciente y por la época en que vivimos, que dentro de esos acuerdos quede claro el alcance del uso de herramientas de IA generativa: en qué tareas se puede usar, cómo se revisa lo que entrega y quién responde por ese resultado.

También recomiendo que cada integrante haga, de manera individual, una auditoría consciente del trabajo de todos antes de cada entrega, y no solo del propio: revisar con calma lo que hicieron los demás para detectar errores, cifras que no coinciden entre documentos o partes del desarrollo que no están al nivel del resto del equipo. Así se pueden corregir a tiempo y no el día de la sustentación.

En lo técnico, recomendaría definir en grupo, antes de comenzar el desarrollo individual del gemelo digital, cómo se van a comunicar los sistemas: los tags, los tópicos de MQTT y quién publica o escucha cada uno, de manera que cuando un portátil tenga lista su parte, los demás ya tengan la infraestructura de comunicaciones lista para recibirla. También recomendaría probar la integración entre los portátiles desde el comienzo y en la misma red donde se va a presentar: en nuestro caso, la red de la universidad bloqueaba el puerto que uno de los portátiles estaba usando, y solo nos dimos cuenta cuando le consultamos a una IA; hasta ese momento pensábamos que el problema estaba en el desarrollo de alguno de los computadores. Igualmente, es clave tener una sola fuente para las cifras del proyecto y guardar respaldos antes de cada cambio, porque en simulaciones grandes como la de NX un error que trabe el computador y obligue a reiniciarlo puede hacer perder horas de trabajo.

#### La inteligencia artificial

Usé la IA generativa de varias formas a lo largo del proyecto:

- **Organización y búsqueda.** Me sirvió para proponer formas de organizar al equipo, para plantear vías de desarrollo cuando había varias opciones y como motor de búsqueda de información técnica y económica. Por ejemplo, para mi aporte sobre los precios de venta de los productos de la empresa láctea, le pedí a Gemini que investigara los precios públicos de las marcas más representativas de los productos y presentaciones que habíamos decidido manejar y que construyera una tabla comparativa; con base en ella decidí qué precios proponer.
- **Asesor técnico.** La usé para resolver problemas de programación y errores en el software, por ejemplo, fallas de comunicación entre Node-RED, el PLC y NX.
- **Manual del software.** Cuando no sabía cómo hacer algo en NX, en Studio 5000 o en Node-RED, o si el programa era capaz de hacerlo, le preguntaba cómo se hacía y si se podía.
- **Imagen de marca y documentos.** La usamos como asesora de imagen de marca para Mekvra y como generadora de documentos, diagramas y presentaciones.
- **Corrección de estilo.** Paso mis textos por una skill de Claude que corrige la ortografía, ajusta algunas palabras y los lleva a un tono más formal y acorde a la necesidad del documento.
- **Modelado de elementos y máquinas.** Descubrí que puedo usar herramientas de IA generativa para modelar elementos mecánicos y mecatrónicos y usarlos en las escenas. Logré resultados tan buenos que, al agregarles propiedades físicas en NX y usarlos como sensores o actuadores, funcionaron igual o mejor que los modelos gratuitos de internet o los que yo podía modelar. Mi esfuerzo ya no se concentró en el modelado, sino en pulir el prompt y la entrada que le daba a estos modelos, lo que exigió en todos los casos un entendimiento profundo de la máquina o pieza, buscando videos de funcionamiento y manuales.

Siempre que la usé para estas tareas revisé lo que me entregaba y volví a iterar con ella hasta que el resultado fue preciso y correcto, porque no todo salía bien a la primera: hubo respuestas con datos equivocados, funciones que el software en realidad no tenía o soluciones que al simular no funcionaban. Ahí pesó el criterio propio, porque las pruebas en NX, en el PLC y en el SCADA eran las que decían si algo servía o no.

La usé principalmente para ahorrar tiempo en esos desarrollos específicos y dedicarlo a lo que más valor tenía: entender el proceso, integrar los sistemas y probar. Bien usada es una herramienta de mucha ayuda, pero no reemplaza saber lo que se está haciendo. Entre más entendía el problema, mejores preguntas le hacía y más útil me resultaba; al final del desarrollo ya sabía cómo preguntarle por errores, dudas específicas sobre alcances técnicos, posibilidades de resolución de problemas y la viabilidad de las ideas que planteaba en mi cabeza y en papel. Es decir, me volví más experto y perspicaz con los prompts que le enviaba.
