import '@fontsource-variable/figtree';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import CssBaseline from '@mui/material/CssBaseline';
import InitColorSchemeScript from '@mui/material/InitColorSchemeScript';
import { ThemeProvider } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v16-appRouter';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Header } from '@/components/header';
import { currentUser } from '@/lib/api';
import { theme } from '@/theme/theme';

export const metadata: Metadata = {
  title: { default: 'Contrata', template: '%s | Contrata' },
  description: 'Contrate serviços com preço fechado e acompanhe cada etapa.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    // suppressHydrationWarning: o script abaixo marca o tema no <html> antes de o React assumir a página.
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        {/* Roda antes da primeira pintura, para quem usa o tema escuro não ver um clarão branco. */}
        <InitColorSchemeScript attribute="data" />
        {/* Envia o CSS gerado no servidor junto com o HTML; sem ele, a página apareceria sem estilo por um instante. */}
        <AppRouterCacheProvider>
          <ThemeProvider theme={theme}>
            <CssBaseline enableColorScheme />
            <Box sx={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column' }}>
              <Header user={user} />
              <Container component="main" maxWidth="lg" sx={{ flex: 1, py: { xs: 3, md: 5 } }}>
                {children}
              </Container>
              <Box component="footer" sx={{ borderTop: 1, borderColor: 'divider', py: 3 }}>
                <Container maxWidth="lg">
                  <Typography variant="body2" color="textSecondary">
                    Projeto de estudo. Pagamentos são simulados e nenhum valor é cobrado.
                  </Typography>
                </Container>
              </Box>
            </Box>
          </ThemeProvider>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
