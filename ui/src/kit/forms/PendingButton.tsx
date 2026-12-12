/* Copy of PendingButton from apps/qms-compliance/_shared/denseTable/States.tsx (kit is self-contained):
 * disabled + "Saving..." + spinner (aria-busy), so a double tap cannot send twice. */
import type { ReactNode } from 'react';
import Button from '@mui/material@5.18.0/Button';
import CircularProgress from '@mui/material@5.18.0/CircularProgress';

export function PendingButton({ pending, pendingLabel = 'Saving…', children, disabled, sx, ...rest }: { pending?: boolean; pendingLabel?: string; children: ReactNode; disabled?: boolean } & Record<string, any>) {
  return (
    <Button
      {...rest}
      sx={[{ '&.Mui-disabled[aria-busy="true"]': { color: 'text.primary', borderColor: 'text.secondary' } }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      disabled={Boolean(disabled) || Boolean(pending)}
      aria-busy={pending ? 'true' : undefined}
      startIcon={pending ? <CircularProgress size={14} color="inherit" aria-hidden="true" /> : rest.startIcon}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}
