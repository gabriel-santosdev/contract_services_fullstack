import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return (words[0]!.charAt(0) + (words.length > 1 ? words.at(-1)!.charAt(0) : '')).toUpperCase();
}

export function PersonAvatar({ name, size }: { name: string; size: number }) {
  return (
    <Avatar
      aria-hidden
      sx={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        fontWeight: 700,
        bgcolor: 'primary.main',
        color: 'primary.contrastText',
      }}
    >
      {initials(name)}
    </Avatar>
  );
}

export function Person({ name, caption }: { name: string; caption?: string }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
      <PersonAvatar name={name} size={caption ? 40 : 28} />
      <Box component="span" sx={{ minWidth: 0 }}>
        {caption && (
          <Typography component="span" variant="body2" color="textSecondary" sx={{ display: 'block' }}>
            {caption}
          </Typography>
        )}
        <Typography component="span" variant="body2" noWrap sx={{ display: 'block', fontWeight: caption ? 650 : 500 }}>
          {name}
        </Typography>
      </Box>
    </Stack>
  );
}
