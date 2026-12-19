import CheckIcon from '@mui/icons-material/CheckCircleOutlined';
import EditIcon from '@mui/icons-material/EditNoteOutlined';
import HandshakeIcon from '@mui/icons-material/HandshakeOutlined';
import PaymentIcon from '@mui/icons-material/LockOutlined';
import SearchIcon from '@mui/icons-material/SearchOutlined';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { CATEGORIES, type Page, type ServiceView } from '@contrata/shared';
import { CategoryIcon } from '@/components/category';
import { EmptyState } from '@/components/empty-state';
import Link from '@/components/link';
import { ServiceCard } from '@/components/service-card';
import { apiGet } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/labels';

type Search = { q?: string; category?: string; cursor?: string };

const STEPS = [
  { icon: <EditIcon />, title: 'Você pede', text: 'Conta o que precisa, sem pagar nada.' },
  { icon: <HandshakeIcon />, title: 'O prestador aceita', text: 'O preço é o do anúncio.' },
  { icon: <PaymentIcon />, title: 'O pagamento é processado', text: 'Só depois do aceite.' },
  { icon: <CheckIcon />, title: 'Você confirma a conclusão', text: 'Com o histórico de cada etapa.' },
];

// Os filtros ficam na URL: dá para compartilhar a página, o botão voltar funciona e a busca não precisa de JavaScript.
export default async function CatalogPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { q, category, cursor } = await searchParams;
  /** Mudar o filtro descarta o cursor, que só faz sentido na lista de onde saiu. */
  const query = (changes: Search) => {
    const entries = Object.entries({ q, category, ...changes }).filter(([, value]) => value) as [string, string][];
    return `?${new URLSearchParams(entries)}`;
  };
  const { items, nextCursor } = await apiGet<Page<ServiceView>>(`/services${query({ cursor })}`);

  return (
    <>
      <Box
        component="section"
        sx={{
          display: 'grid',
          gridTemplateColumns: { md: 'minmax(0, 1.35fr) minmax(0, 1fr)' },
          gap: { xs: 4, md: 8 },
          alignItems: 'center',
          p: { xs: 3, sm: 5, md: 7 },
          borderRadius: 2,
          color: '#fff',
          background: 'light-dark(#00563f, #0f3527)',
        }}
      >
        <div>
          <Typography variant="h1">Contrate com preço fechado</Typography>
          <Typography sx={{ mt: 2, fontSize: '1.15rem' }}>
            Encontre quem faz, combine pelo site e acompanhe do pedido à conclusão.
          </Typography>
          <Stack component="form" role="search" direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 4 }}>
            <TextField
              id="q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Pintura, limpeza, site…"
              fullWidth
              slotProps={{
                htmlInput: { maxLength: 100, 'aria-label': 'Buscar serviços' },
                input: { startAdornment: <SearchIcon aria-hidden sx={{ mr: 1, color: 'text.secondary' }} /> },
              }}
              sx={{ '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
            />
            {category && <input type="hidden" name="category" value={category} />}
            <Button type="submit" variant="contained" color="secondary" size="large" sx={{ px: 4, minHeight: 56 }}>
              Buscar
            </Button>
          </Stack>
        </div>
        {/* Só em telas largas: no celular, os serviços precisam aparecer logo. */}
        <Stack component="ol" spacing={2.5} sx={{ display: { xs: 'none', md: 'flex' }, listStyle: 'none', m: 0, p: 0 }}>
          {STEPS.map((step) => (
            <Stack key={step.title} component="li" direction="row" spacing={2} sx={{ alignItems: 'center' }}>
              <Box
                aria-hidden
                sx={{
                  width: 46,
                  height: 46,
                  flexShrink: 0,
                  borderRadius: 1,
                  display: 'grid',
                  placeItems: 'center',
                  bgcolor: 'secondary.main',
                  color: 'secondary.contrastText',
                }}
              >
                {step.icon}
              </Box>
              <div>
                <Typography sx={{ fontWeight: 700 }}>{step.title}</Typography>
                <Typography variant="body2">{step.text}</Typography>
              </div>
            </Stack>
          ))}
        </Stack>
      </Box>

      <Stack component="nav" aria-label="Categorias" direction="row" useFlexGap spacing={1} sx={{ my: 4, flexWrap: 'wrap' }}>
        {[undefined, ...CATEGORIES].map((value) => {
          const active = category === value;
          return (
            <Chip
              key={value ?? 'todas'}
              component={Link}
              href={`/${query({ category: value })}`}
              clickable
              label={value ? CATEGORY_LABEL[value] : 'Todas'}
              icon={value && <CategoryIcon category={value} />}
              aria-current={active ? 'true' : undefined}
              color={active ? 'primary' : 'default'}
              variant={active ? 'filled' : 'outlined'}
              sx={{ height: 44, borderRadius: 99, px: 0.75, fontSize: '0.95rem' }}
            />
          );
        })}
      </Stack>

      <Typography variant="h2" sx={{ mb: 2.5 }}>
        {q ? `Resultados para “${q}”` : 'Serviços disponíveis'}
      </Typography>
      {items.length === 0 && (
        <EmptyState
          title="Nenhum serviço encontrado"
          action={
            <Button component={Link} href="/" variant="contained">
              Ver todos
            </Button>
          }
        >
          Tente outra palavra ou outra categoria.
        </EmptyState>
      )}
      <Box
        component="ul"
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
          gap: 2.5,
          listStyle: 'none',
          m: 0,
          p: 0,
        }}
      >
        {items.map((service) => (
          <ServiceCard key={service.id} service={service} />
        ))}
      </Box>
      {nextCursor && (
        <Box sx={{ mt: 4, textAlign: 'center' }}>
          <Button component={Link} href={`/${query({ cursor: nextCursor })}`} variant="outlined" size="large">
            Próxima página
          </Button>
        </Box>
      )}
    </>
  );
}
