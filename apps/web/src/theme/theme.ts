'use client';
import { createTheme } from '@mui/material/styles';

// Toda cor, fonte e raio sai daqui. As telas usam nomes ('primary.main'), e não valores soltos.
export const theme = createTheme({
  // Com variáveis CSS, o tema escuro é só outro conjunto de valores: o servidor entrega o mesmo HTML para os dois.
  cssVariables: { colorSchemeSelector: 'data' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#00563f', dark: '#00402f', light: '#2f7a62' },
        secondary: { main: '#f6c94c', contrastText: '#2b2100' },
        success: { main: '#1b7a4b' },
        warning: { main: '#8a5300' },
        error: { main: '#b3261e' },
        info: { main: '#1f5fa8' },
        background: { default: '#f5f7f5', paper: '#ffffff' },
        text: { primary: '#13211a', secondary: '#54645b' },
        divider: '#dde5df',
      },
    },
    dark: {
      palette: {
        primary: { main: '#7fd6b0', contrastText: '#06251a' },
        secondary: { main: '#f6c94c', contrastText: '#2b2100' },
        success: { main: '#6fd39c' },
        warning: { main: '#f0c36a' },
        error: { main: '#ff9d94' },
        info: { main: '#8fc1ff' },
        background: { default: '#0d1310', paper: '#161e1a' },
        text: { primary: '#e9f0eb', secondary: '#a3b5aa' },
        divider: '#2a3730',
      },
    },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: "'Figtree Variable', system-ui, 'Segoe UI', sans-serif",
    h1: { fontSize: 'clamp(2rem, 5vw, 3.25rem)', fontWeight: 800, lineHeight: 1.08, textWrap: 'balance' },
    h2: { fontSize: 'clamp(1.6rem, 3.5vw, 2.1rem)', fontWeight: 750, lineHeight: 1.15, textWrap: 'balance' },
    h3: { fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.25 },
    h6: { fontWeight: 700 },
    button: { textTransform: 'none', fontWeight: 650 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 10 }, sizeLarge: { minHeight: 48 } },
    },
    MuiPaper: { defaultProps: { variant: 'outlined' } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
  },
});
