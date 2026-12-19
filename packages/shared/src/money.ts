const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Dinheiro circula sempre em centavos inteiros; só vira decimal na ponta, para exibição. */
export const formatCents = (cents: number) => brl.format(cents / 100);
