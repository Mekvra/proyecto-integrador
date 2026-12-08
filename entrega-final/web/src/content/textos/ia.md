---
titulo: Uso de IA generativa en el proyecto.
resumen: Para qué usamos herramientas de IA generativa, qué revisamos y corregimos a mano y qué aprendimos de ese uso.
---

El equipo usó Claude (Anthropic) y Claude Code. También se usaron Gemini, para buscar precios públicos de marcas representativas, y una skill de Claude para revisar ortografía y estilo.

El uso se distribuyó por componente. En el modelado, la IA ayudó a buscar fuentes sobre plantas lácteas, a orientarse en Simulink y MATLAB, y a modelar elementos mecánicos y mecatrónicos del gemelo digital en NX. En la programación, ayudó a automatizar Tecnomatix, a resolver fallas de comunicación entre Node-RED, el PLC y NX, y a estructurar la programación paramétrica del robot en RAPID. En la celda robotizada, apoyó el modelado y la configuración de las conexiones lógicas que acercan la simulación al funcionamiento real. En la interfaz, ayudó con el diseño visual de la pantalla HMI y con la mayor parte del código de la página del tronco común. También sirvió para validar conocimientos financieros.

En general, la IA se usó cuando hacía falta una fuente o una orientación concreta, y sus respuestas se tomaron como punto de partida. Antes de usarlas, se contrastaron con la guía técnica, las recetas o las pruebas en NX, el PLC y el SCADA.

Dos ejemplos muestran el riesgo. La IA propuso una incubación de 5 a 5,5 horas sin verificarla, y la receta de fresa indica 5,25 horas. También estimó en 5 a 15 minutos el tiempo de producción de un lote, sin base, cuando las recetas dan 8 a 9 horas en el fermentador.

Los aportes de la IA fueron fuentes, orientación de modelado, código de partida, alternativas de desarrollo y ayuda para detectar fallas. El equipo aportó los modelos ISA-88, las recetas, la selección de cifras y las decisiones de diseño, que se tomaron en conjunto.

Como fortaleza, la IA redujo el tiempo de búsqueda de fuentes y dio orientación en herramientas que no se dominaban, como Simulink, MATLAB y HTML. Como limitaciones, aparecieron respuestas con datos equivocados, funciones que el software no tenía y soluciones que fallaban al simular. También surgieron explicaciones lógicas sobre la eficiencia energética global que no tenían respaldo en las cifras recogidas. Un integrante reconoce que confió de más en el código HTML por su poca base en ese lenguaje.

En el aprendizaje, el equipo aprendió a pedir fuentes, a verificar antes de usar un resultado y a formular preguntas más precisas. La IA, bien usada, ayuda mucho, pero no reemplaza saber lo que se está haciendo. Una reflexión la describe como una segunda mirada, y otra como un aprendizaje continuo. Acelera la implementación, pero el criterio de ingeniería y la responsabilidad técnica y ética siguen siendo del equipo.
