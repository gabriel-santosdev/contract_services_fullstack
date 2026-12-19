/** Falhas esperadas, com um código estável para o cliente. Qualquer outro erro é defeito nosso e vira 500. */
export class AppError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} não encontrado.`);
export const staleVersion = () =>
  new AppError(409, 'STALE_VERSION', 'O contrato mudou enquanto você olhava. Confira o estado atual e tente de novo.');
