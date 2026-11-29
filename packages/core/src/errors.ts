export type OauthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_scope"
  | "unauthorized_client"
  | "unsupported_grant_type"
  | "server_error";

export class OauthError extends Error {
  readonly code: OauthErrorCode;
  readonly status: number;
  readonly oauthDescription: string;

  constructor(code: OauthErrorCode, description: string, status = 400) {
    super(description);
    this.name = "OauthError";
    this.code = code;
    this.status = status;
    this.oauthDescription = description;
  }

  toBody(): { error: OauthErrorCode; error_description: string } {
    return { error: this.code, error_description: this.oauthDescription };
  }
}

export function invalidClient(description = "Client authentication failed"): OauthError {
  return new OauthError("invalid_client", description, 401);
}

export function invalidScope(description: string): OauthError {
  return new OauthError("invalid_scope", description, 400);
}
