'use client';
import ContractIcon from '@mui/icons-material/DescriptionOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import StoreIcon from '@mui/icons-material/StorefrontOutlined';
import Alert from '@mui/material/Alert';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import type { SessionUser } from '@contrata/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Link from '@/components/link';
import { PersonAvatar } from '@/components/person';
import { send } from '@/lib/client';
import { useSubmit } from '@/lib/use-submit';

export function UserMenu({ user }: { user: SessionUser }) {
  const router = useRouter();
  const { disabled, error, submit } = useSubmit();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  const logout = () =>
    submit(async () => {
      await send('POST', '/auth/logout');
      router.push('/');
      router.refresh();
    });

  const links = [
    { href: '/', label: 'Serviços', icon: <SearchIcon fontSize="small" /> },
    { href: '/contratos', label: 'Contratos', icon: <ContractIcon fontSize="small" /> },
  ];
  if (user.role === 'PROVIDER') {
    links.push({ href: '/meus-servicos', label: 'Meus serviços', icon: <StoreIcon fontSize="small" /> });
  }
  return (
    <>
      <IconButton
        aria-label={`Menu da conta de ${user.name}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        disabled={disabled}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <PersonAvatar name={user.name} size={34} />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 220 } } }}
      >
        <Typography component="li" role="presentation" sx={{ px: 2, pt: 1, fontWeight: 700 }}>
          {user.name}
        </Typography>
        <Typography component="li" role="presentation" variant="body2" color="textSecondary" sx={{ px: 2, pb: 1 }}>
          {user.role === 'CLIENT' ? 'Conta de cliente' : 'Conta de prestador'}
        </Typography>
        <Divider component="li" />
        {/* No celular a barra não tem espaço, e a navegação fica aqui. */}
        {links.map((link) => (
          <MenuItem
            key={link.href}
            component={Link}
            href={link.href}
            onClick={close}
            sx={{ display: { md: 'none' }, minHeight: 48 }}
          >
            <ListItemIcon>{link.icon}</ListItemIcon>
            {link.label}
          </MenuItem>
        ))}
        <MenuItem disabled={disabled} onClick={logout} sx={{ minHeight: 48 }}>
          <ListItemIcon>
            <LogoutIcon fontSize="small" />
          </ListItemIcon>
          Sair
        </MenuItem>
        {error && <Alert severity="error">{error}</Alert>}
      </Menu>
    </>
  );
}
