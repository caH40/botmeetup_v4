export function getErrorMessage(error: unknown): string {
  if (error instanceof TypeError) {
    return 'Нет соединения с сервером. Попробуйте ещё раз.';
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Произошла ошибка. Попробуйте ещё раз.';
}
