import BrushIcon from '@mui/icons-material/BrushOutlined';
import CleaningIcon from '@mui/icons-material/CleaningServicesOutlined';
import CodeIcon from '@mui/icons-material/CodeOutlined';
import HandymanIcon from '@mui/icons-material/HandymanOutlined';
import SchoolIcon from '@mui/icons-material/SchoolOutlined';
import Box from '@mui/material/Box';
import type { Category } from '@contrata/shared';

const VISUAL: Record<Category, { Icon: typeof BrushIcon; background: string; color: string }> = {
  REFORMAS: { Icon: HandymanIcon, background: 'light-dark(#fbe3d6, #43261a)', color: 'light-dark(#8f3d14, #ffb692)' },
  LIMPEZA: { Icon: CleaningIcon, background: 'light-dark(#d8ecfa, #173246)', color: 'light-dark(#125a87, #98d2f8)' },
  TECNOLOGIA: { Icon: CodeIcon, background: 'light-dark(#e5e2fb, #2b2851)', color: 'light-dark(#453aa3, #c3bdff)' },
  DESIGN: { Icon: BrushIcon, background: 'light-dark(#fadfeb, #452032)', color: 'light-dark(#98285d, #ffaecf)' },
  AULAS: { Icon: SchoolIcon, background: 'light-dark(#fbeec5, #3f3412)', color: 'light-dark(#705200, #f3d27a)' },
};

/** Faixa colorida com o ícone da categoria. Faz o papel da foto, já que o projeto não tem upload. */
export function CategoryCover({ category, height }: { category: Category; height: number }) {
  const { Icon, background, color } = VISUAL[category];
  return (
    <Box
      aria-hidden
      sx={{
        height: '100%',
        minHeight: height,
        background,
        color,
        display: 'grid',
        placeItems: 'center',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <Icon sx={{ position: 'absolute', right: -height * 0.45, bottom: -height * 0.35, fontSize: height * 1.25, opacity: 0.14 }} />
      <Icon sx={{ fontSize: Math.min(height * 0.42, 72) }} />
    </Box>
  );
}

export function CategoryIcon({ category }: { category: Category }) {
  const { Icon } = VISUAL[category];
  return <Icon />;
}
