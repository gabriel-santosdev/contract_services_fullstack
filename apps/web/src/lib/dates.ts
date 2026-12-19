// Fuso fixo: o servidor roda em UTC e mostraria a hora errada.
const timeZone = 'America/Sao_Paulo';
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone });
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone });

export const formatDate = (iso: string) => date.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
