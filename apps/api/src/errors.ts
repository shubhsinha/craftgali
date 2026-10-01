import type { ApiProblem } from "@craftgali/shared/contracts";

/**
 * The one error the routes throw on purpose.
 *
 * It carries an HTTP status and the exact `ApiProblem` body the web app reads,
 * so a route can say `throw bad("Give the piece a title.", "title")` and the
 * form on the other side puts that sentence beside that field.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public field?: string,
    public code?: string,
  ) {
    super(message);
  }

  body(): ApiProblem {
    const body: ApiProblem = { error: this.message };
    if (this.field) body.field = this.field;
    if (this.code) body.code = this.code;
    return body;
  }
}

export const bad = (message: string, field?: string) => new ApiError(400, message, field);
export const unauthorized = (message = "Sign in first.") => new ApiError(401, message);
export const forbidden = (message: string) => new ApiError(403, message);
export const notFound = (message = "Not found.") => new ApiError(404, message);
export const conflict = (message: string, field?: string, code?: string) =>
  new ApiError(409, message, field, code);
export const tooMany = (message: string) => new ApiError(429, message);

export const UUID = /^[0-9a-f-]{36}$/i;
