'use client';
import Alert from '@mui/material/Alert';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import type { ContractStatus } from '@contrata/shared';

const STEPS = ['Pedido', 'Aceite', 'Pagamento', 'Serviço', 'Fim'];

/** Quantas etapas já terminaram em cada estado. `null`: o contrato foi encerrado no meio do caminho. */
const DONE: Record<ContractStatus, number | null> = {
  REQUESTED: 1,
  PAYMENT_PENDING: 2,
  PAYMENT_FAILED: 2,
  ACTIVE: 3,
  COMPLETED: 5,
  REJECTED: null,
  CANCELLED: null,
};

export function ContractProgress({ status }: { status: ContractStatus }) {
  const done = DONE[status];
  if (done === null) {
    return (
      <Alert severity="info">
        {status === 'REJECTED' ? 'O prestador recusou este pedido.' : 'Este pedido foi cancelado.'} Nada foi cobrado.
      </Alert>
    );
  }
  return (
    <Stepper activeStep={done} alternativeLabel>
      {STEPS.map((label, index) => (
        <Step key={label}>
          <StepLabel
            error={status === 'PAYMENT_FAILED' && index === done}
            sx={{ '& .MuiStepLabel-label': { fontSize: { xs: '0.8rem', sm: '0.9rem' } } }}
          >
            {label}
          </StepLabel>
        </Step>
      ))}
    </Stepper>
  );
}
