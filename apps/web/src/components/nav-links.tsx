'use client';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import type { Role } from '@contrata/shared';
import { usePathname } from 'next/navigation';
import Link from '@/components/link';

export function NavLinks({ role }: { role: Role | undefined }) {
  const pathname = usePathname();
  const links = [{ href: '/', label: 'Serviços', active: pathname === '/' || pathname.startsWith('/servicos') }];
  if (role === 'PROVIDER') links.push({ href: '/meus-servicos', label: 'Meus serviços', active: pathname === '/meus-servicos' });
  if (role) links.push({ href: '/contratos', label: 'Contratos', active: pathname.startsWith('/contratos') });
  return (
    <Stack
      component="nav"
      aria-label="Principal"
      direction="row"
      spacing={0.5}
      sx={{ display: { xs: 'none', md: 'flex' } }}
    >
      {links.map((link) => (
        <Button
          key={link.href}
          component={Link}
          href={link.href}
          aria-current={link.active ? 'page' : undefined}
          color={link.active ? 'primary' : 'inherit'}
          sx={{ bgcolor: link.active ? 'action.hover' : undefined, px: 1.75 }}
        >
          {link.label}
        </Button>
      ))}
    </Stack>
  );
}
