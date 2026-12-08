// Puntos de partida para no empezar de cero. Sirven para cualquier industria;
// se abren en el editor para completarlos (canal, etapa, personas) antes de guardar.

import type { Definicion } from './reglas.ts';

export interface Receta {
  clave: string;
  titulo: string;
  descripcion: string;
  crear: (o: { canalId: string; etapaGanadaId: string }) => Definicion;
}

export const RECETAS: Receta[] = [
  {
    clave: 'bienvenida',
    titulo: 'Bienvenida al primer mensaje',
    descripcion: 'Responde al instante a quien escribe por primera vez y lo reparte entre el equipo.',
    crear: ({ canalId }) => ({
      nombre: 'Bienvenida al primer mensaje',
      disparador: 'MENSAJE_RECIBIDO',
      filtro: { canalId, contiene: '', soloPrimero: true },
      unaVezPorContacto: true,
      pasos: [
        {
          tipo: 'ENVIAR_MENSAJE',
          canalId,
          texto: 'Hola {{nombre}}, gracias por escribir a {{empresa}}. En unos minutos te atiende alguien del equipo.',
          asunto: '',
          plantilla: '',
          idioma: 'es',
        },
        { tipo: 'ASIGNAR', modo: 'REPARTIR', personas: [], soloSiSinResponsable: true },
      ],
    }),
  },
  {
    clave: 'seguimiento',
    titulo: 'Seguimiento si no responde',
    descripcion: 'A un contacto nuevo le escribe al día siguiente y, si sigue sin responder, crea una tarea para llamarlo.',
    crear: ({ canalId }) => ({
      nombre: 'Seguimiento de contactos nuevos',
      disparador: 'CONTACTO_CREADO',
      filtro: { origen: '' },
      unaVezPorContacto: true,
      pasos: [
        { tipo: 'ESPERAR', cantidad: 1, unidad: 'DIAS' },
        { tipo: 'CONDICION', si: 'NO_RESPONDIO', etiqueta: '' },
        {
          tipo: 'ENVIAR_MENSAJE',
          canalId,
          texto: 'Hola {{nombre}}, ¿pudiste revisar lo que conversamos? Quedo atento a cualquier duda.',
          asunto: '',
          plantilla: '',
          idioma: 'es',
        },
        { tipo: 'ESPERAR', cantidad: 2, unidad: 'DIAS' },
        { tipo: 'CONDICION', si: 'NO_RESPONDIO', etiqueta: '' },
        { tipo: 'CREAR_TAREA', titulo: 'Llamar a {{nombre_completo}}', venceEnDias: 0, asignarA: 'RESPONSABLE' },
      ],
    }),
  },
  {
    clave: 'ganada',
    titulo: 'Después de una venta',
    descripcion: 'Al ganar una oportunidad, marca al contacto como cliente y agenda pedirle referidos.',
    crear: ({ etapaGanadaId }) => ({
      nombre: 'Después de una venta',
      disparador: 'OPORTUNIDAD_EN_ETAPA',
      filtro: { etapaId: etapaGanadaId },
      unaVezPorContacto: false,
      pasos: [
        { tipo: 'ETIQUETA', accion: 'AGREGAR', etiqueta: 'cliente' },
        { tipo: 'CREAR_TAREA', titulo: 'Pedir referidos a {{nombre}}', venceEnDias: 7, asignarA: 'RESPONSABLE' },
      ],
    }),
  },
];
