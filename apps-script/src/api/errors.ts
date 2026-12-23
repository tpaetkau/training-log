import type { ApiErrorBody, ErrorCode, SavedUnit } from '../../../shared/api';

/** An expected failure. Its message goes to the app as is, so write it for Tyler. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly extra: { details?: string[]; current?: SavedUnit } = {},
  ) {
    super(message);
  }

  toBody(): ApiErrorBody {
    return { code: this.code, message: this.message, ...this.extra };
  }
}

export function invalid(details: string[]): ApiError {
  return new ApiError('invalid', details.join('. '), { details });
}
