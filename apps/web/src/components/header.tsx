import HandshakeIcon from '@mui/icons-material/Handshake';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import type { SessionUser } from '@contrata/shared';
import Link from '@/components/link';
import { NavLinks } from '@/components/nav-links';
import { ThemeToggle } from '@/components/theme-toggle';
import { UserMenu } from '@/components/user-menu';

export function Header({ user }: { user: SessionUser | null }) {
  return (
    <AppBar
      position="sticky"
      variant="elevation"
      elevation={0}
      sx={{
        bgcolor: 'background.paper',
        color: 'text.primary',
        backgroundImage: 'none',
        borderBottom: 1,
        borderColor: 'divider',
        borderRadius: 0,
      }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ gap: { xs: 0.5, sm: 1.5 } }}>
          <Typography
            component={Link}
            href="/"
            variant="h3"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              mr: { md: 3 },
              color: 'primary.main',
              textDecoration: 'none',
            }}
          >
            <HandshakeIcon aria-hidden />
            Contrata
          </Typography>
          <NavLinks role={user?.role} />
          <Box sx={{ flexGrow: 1 }} />
          <ThemeToggle />
          {user ? (
            <UserMenu user={user} />
          ) : (
            <Button component={Link} href="/entrar" variant="contained">
              Entrar
            </Button>
          )}
        </Toolbar>
      </Container>
    </AppBar>
  );
}
