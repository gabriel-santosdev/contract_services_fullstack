import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import type { ReactNode } from 'react';

type Props = { children: ReactNode; aside: ReactNode; asideFirst?: boolean };

/**
 * Conteúdo à esquerda e painel de ação à direita, que acompanha a rolagem. No celular, um embaixo do outro;
 * `asideFirst` põe o painel em cima quando agir importa mais que ler.
 */
export function SplitLayout({ children, aside, asideFirst }: Props) {
  const columns = { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 360px' };
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: columns, gap: 3, alignItems: 'start' }}>
      <div>{children}</div>
      <Paper component="aside" sx={{ p: 3, order: { xs: asideFirst ? -1 : 0, md: 0 }, position: { md: 'sticky' }, top: { md: 88 } }}>
        {aside}
      </Paper>
    </Box>
  );
}
