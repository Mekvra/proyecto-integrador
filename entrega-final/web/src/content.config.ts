// Definición del contenido editable de la página.
// Para cambiar textos, edita los archivos .md dentro de src/content/ (no hace falta tocar este archivo).
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Textos largos de la página: empresa, reto, propuesta, aprendizaje...
const textos = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/textos' }),
  schema: z.object({
    titulo: z.string(),
    resumen: z.string().optional(),
    niveles: z
      .array(
        z.object({
          codigo: z.string(),
          capa: z.string().optional(),
          icono: z.string().optional(),
          nombre: z.string(),
          herramienta: z.string(),
          funcion: z.string(),
          sube: z.array(z.string()).default([]),
          baja: z.array(z.string()).default([]),
        }),
      )
      .optional(),
  }),
});

const etapa = z.object({
  nombre: z.string(),
  tipo: z.string(),
  variables: z.array(z.string()).default([]),
});

// Líneas de producción (una por archivo). El orden define el orden de las pestañas.
const lineas = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/lineas' }),
  schema: z.object({
    nombre: z.string(),
    orden: z.number(),
    detallada: z.boolean().default(false),
    resumen: z.string(),
    productos: z
      .array(
        z.object({
          codigo: z.string(),
          nombre: z.string(),
          descripcion: z.string(),
          datos: z.array(z.object({ k: z.string(), v: z.string() })),
          presentaciones: z.array(z.string()),
        }),
      )
      .default([]),
    etapas: z.array(etapa),
  }),
});

// Módulos del curso con su estado de avance.
const modulos = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/modulos' }),
  schema: z.object({
    numero: z.string(),
    titulo: z.string(),
    estado: z.enum(['pendiente', 'en-desarrollo', 'completado']),
    responsables: z.string(),
    carpeta: z.string().optional(),
    pagina: z.string().optional(),
    entregables: z.array(z.string()),
  }),
});

// Integrantes del equipo. El cuerpo del archivo es su reflexión individual.
const equipo = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/equipo' }),
  schema: z.object({
    numero: z.number(),
    nombre: z.string(),
    rol: z.string(),
    github: z.string(),
    sigla: z.string().default(''),
    // Foto opcional: archivo en public/equipo/ (por ejemplo "janan.jpg"). Sin foto se muestran las iniciales.
    foto: z.string().optional(),
    // Lo que tiene a cargo (responsable o aprobador en la matriz RACI del proyecto).
    tareas: z.array(z.string()).default([]),
  }),
});

export const collections = { textos, lineas, modulos, equipo };
