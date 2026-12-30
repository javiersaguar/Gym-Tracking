import type { Config } from 'tailwindcss';

/**
 * Sistema de diseño de Gym Tracking.
 *
 * Papel, tinta y un solo azul. El color es un recurso escaso: el azul marca lo
 * activo y dibuja los datos, y los estados siempre van con su texto al lado.
 * La jerarquía la dan el espacio y la tipografía, no las cajas ni las sombras.
 *
 * Los colores son variables de CSS porque hay dos juegos, claro y oscuro: los
 * valores están en `src/index.css`, con su contraste comprobado en los dos.
 *
 * Radios, y no hay otros:
 *   sm  6   piezas dentro de un control
 *   lg  10  botones, campos y filas que se tocan
 *   xl  16  tarjetas
 *   2xl 24  hojas y la barra del entreno
 *   full    etiquetas y pastillas
 *
 * Capas, de abajo arriba: bar (cabeceras), dock (barras inferiores), toast
 * (avisos), banner (versión nueva), night (pantalla atenuada del descanso). Las
 * hojas usan `<dialog>`, que va por encima de todas sin necesitar número.
 */

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  /* En táctil, `:hover` se queda pegado tras pulsar: solo con ratón. */
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      borderColor: ({ theme }) => ({ ...theme('colors'), DEFAULT: token('line') }),
      divideColor: ({ theme }) => ({ ...theme('colors'), DEFAULT: token('line') }),

      colors: {
        canvas: token('canvas'),
        paper: token('paper'),
        sunken: token('sunken'),
        line: { DEFAULT: token('line'), soft: token('line-soft'), strong: token('line-strong') },
        ink: { DEFAULT: token('ink'), soft: token('ink-soft'), muted: token('ink-muted'), faint: token('ink-faint') },
        accent: { DEFAULT: token('accent'), deep: token('accent-deep'), wash: token('accent-wash') },
        good: { wash: token('good-wash'), ink: token('good-ink') },
        warn: { wash: token('warn-wash'), ink: token('warn-ink') },
        bad: { wash: token('bad-wash'), ink: token('bad-ink') },
        /* Rampa de los gráficos: un tono, de menos a más. */
        viz: { 1: token('viz-1'), 2: token('viz-2'), 3: token('viz-3'), 4: token('viz-4'), 5: token('viz-5') },
        scrim: token('scrim'),
      },

      fontFamily: {
        /* La tipografía del sistema trae tamaños ópticos afinados, no pesa
           nada y no deja de funcionar sin cobertura. */
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          'SF Pro Text',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'system-ui',
          'sans-serif',
        ],
        display: ['"Instrument Serif"', 'ui-serif', 'Georgia', 'serif'],
      },

      /* El tracking depende del tamaño: negativo al crecer, algo positivo al
         encoger. El interlineado, al revés. */
      fontSize: {
        micro: ['0.75rem', { lineHeight: '1rem', letterSpacing: '0.008em' }],
        caption: ['0.8125rem', { lineHeight: '1.15rem', letterSpacing: '0.002em' }],
        body: ['0.9375rem', { lineHeight: '1.4rem', letterSpacing: '-0.004em' }],
        title: ['1.0625rem', { lineHeight: '1.4rem', letterSpacing: '-0.014em' }],
        'title-lg': ['1.3125rem', { lineHeight: '1.6rem', letterSpacing: '-0.018em' }],
        display: ['1.875rem', { lineHeight: '1.1', letterSpacing: '-0.02em' }],
        'display-lg': ['2.625rem', { lineHeight: '1.04', letterSpacing: '-0.028em' }],
        'display-xl': ['3.5rem', { lineHeight: '1', letterSpacing: '-0.032em' }],
        figure: ['1.25rem', { lineHeight: '1.25rem', letterSpacing: '-0.02em' }],
        'figure-lg': ['1.75rem', { lineHeight: '1.75rem', letterSpacing: '-0.026em' }],
        'figure-xl': ['2.5rem', { lineHeight: '2.5rem', letterSpacing: '-0.03em' }],
      },
      letterSpacing: { label: '0.07em' },

      borderRadius: { DEFAULT: '10px', sm: '6px', md: '8px', lg: '10px', xl: '16px', '2xl': '24px' },

      boxShadow: { float: 'var(--shadow-float)', thumb: 'var(--shadow-thumb)', none: 'none' },

      zIndex: { bar: '30', dock: '40', toast: '60', banner: '70', night: '80' },

      transitionTimingFunction: {
        out: 'var(--ease-out)',
        'in-out': 'var(--ease-in-out)',
        sheet: 'var(--ease-sheet)',
      },
      transitionDuration: { press: '140ms', pop: '180ms', panel: '240ms', sheet: '380ms' },
    },
  },
  plugins: [],
} satisfies Config;
