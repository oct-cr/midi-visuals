export const APP_CONFIG = {
  welcome: {
    visible: false,
  },
  visualizer: {
    noteColors: [
      '#ff3b5c',
      '#ff6b35',
      '#ffb000',
      '#f4df4e',
      '#76d94c',
      '#20c997',
      '#20c5d8',
      '#3d8bfd',
      '#6554e8',
      '#9c5de5',
      '#db4dd8',
      '#ff4f9a',
    ],
    ambientUpdateIntervalMs: 334,
  },
  display: {
    maxLogLines: 200,
  },
  demo: {
    firstNote: 48,
    keyCodes: [
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
      'Digit5',
      'Digit6',
      'Digit7',
      'Digit8',
      'Digit9',
      'Digit0',
    ],
  },
} as const
