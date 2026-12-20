import { ApiError } from "../../../../shared/http/errors.js";

type CognitoResponse = Record<string, unknown>;

function requiredConfig() {
  const region = process.env.COGNITO_REGION ?? process.env.AWS_REGION ?? "ap-south-1";
  const clientId = process.env.COGNITO_APP_CLIENT_ID;
  if (!clientId || !/^[a-z0-9-]+$/.test(region)) throw new ApiError(503, "AUTH_NOT_CONFIGURED", "Authentication is not configured on the server.");
  return { endpoint: `https://cognito-idp.${region}.amazonaws.com/`, clientId };
}

export async function cognitoRequest<T extends CognitoResponse = CognitoResponse>(
  target: string,
  input: Record<string, unknown>,
  includeClientId = true,
): Promise<T> {
  const { endpoint, clientId } = requiredConfig();
  const response = await fetch(endpoint, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify({ ...(includeClientId ? { ClientId: clientId } : {}), ...input }),
  }).catch(() => { throw new ApiError(503, "AUTH_UNAVAILABLE", "Sign-in service temporarily unavailable."); });
  const payload = await response.json().catch(() => ({})) as CognitoResponse;
  if (!response.ok) {
    const rawType = typeof payload.__type === "string" ? payload.__type : "";
    const errorName = rawType.split("#").pop()?.split(":").pop() ?? "CognitoError";
    if (errorName === "UserNotFoundException" && ["ForgotPassword", "ResendConfirmationCode"].includes(target)) return {} as T;
    if (errorName === "RefreshTokenReuseException") throw new ApiError(401, "SESSION_EXPIRED", "Sign in again.");
    if (response.status >= 500) throw new ApiError(503, "AUTH_UNAVAILABLE", "Sign-in service temporarily unavailable.");
    const messages: Record<string, [number, string, string]> = {
      UsernameExistsException: [409, "ACCOUNT_EXISTS", "An account with this email already exists."],
      UserNotFoundException: [401, "INVALID_CREDENTIALS", "Email or password is incorrect."],
      NotAuthorizedException: [401, "INVALID_CREDENTIALS", "Email or password is incorrect."],
      UserNotConfirmedException: [403, "EMAIL_NOT_VERIFIED", "Verify your email address before signing in."],
      CodeMismatchException: [400, "INVALID_CODE", "The verification code is incorrect."],
      ExpiredCodeException: [400, "CODE_EXPIRED", "The verification code has expired. Request a new code."],
      InvalidPasswordException: [400, "WEAK_PASSWORD", "The password does not meet the account security requirements."],
      InvalidParameterException: [400, "INVALID_AUTH_INPUT", "Some authentication details are invalid."],
      TooManyRequestsException: [429, "TOO_MANY_REQUESTS", "Too many attempts. Please wait and try again."],
      LimitExceededException: [429, "LIMIT_EXCEEDED", "The request limit was reached. Please try again later."],
      PasswordResetRequiredException: [403, "PASSWORD_RESET_REQUIRED", "Reset your password before signing in."],
    };
    const [status, code, message] = messages[errorName] ?? [400, "AUTHENTICATION_FAILED", "The authentication request could not be completed."];
    throw new ApiError(status, code, message);
  }
  return payload as T;
}
