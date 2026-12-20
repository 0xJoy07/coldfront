import { ApiError, badRequest } from "../../../shared/http/errors.js";
import { cognitoRequest } from "../infrastructure/cognito/client.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function emailValue(value: unknown): string {
  if (typeof value !== "string" || !emailPattern.test(value.trim()) || value.trim().length > 254) throw badRequest("A valid email address is required.");
  return value.trim().toLowerCase();
}
function passwordValue(value: unknown): string {
  if (typeof value !== "string" || value.length < 10 || value.length > 256) throw badRequest("Password must contain at least 10 characters.");
  return value;
}
function requiredText(value: unknown, field: string, max = 100): string {
  if (typeof value !== "string" || value.trim().length < 1 || value.trim().length > max) throw badRequest(`${field} is required and must be at most ${max} characters.`);
  return value.trim();
}
function tokenResponse(result: Record<string, unknown>) {
  const auth = result.AuthenticationResult as Record<string, unknown> | undefined;
  if (!auth?.IdToken || !auth.AccessToken) throw new ApiError(403, "AUTH_CHALLENGE_REQUIRED", "This account requires an additional sign-in step that is not enabled in this version.");
  return {
    idToken: auth.IdToken, accessToken: auth.AccessToken, refreshToken: auth.RefreshToken,
    expiresIn: auth.ExpiresIn, tokenType: auth.TokenType,
  };
}
export async function registerAccount(input: Record<string, unknown>) {
  const email = emailValue(input.email); const password = passwordValue(input.password);
  const displayName = requiredText(input.displayName, "displayName", 80);
  const attributes: Array<{ Name: string; Value: string }> = [
    { Name: "email", Value: email }, { Name: "name", Value: displayName },
  ];
  if (typeof input.phone === "string" && input.phone.trim()) {
    const phone = input.phone.trim();
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw badRequest("Phone number must use international format, for example +919876543210.");
    attributes.push({ Name: "phone_number", Value: phone });
  }
  try {
    await cognitoRequest("SignUp", { Username: email, Password: password, UserAttributes: attributes });
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "ACCOUNT_EXISTS") throw error;
  }
  return { submitted: true };
}
export async function confirmRegistration(input: Record<string, unknown>) {
  await cognitoRequest("ConfirmSignUp", { Username: emailValue(input.email), ConfirmationCode: requiredText(input.code, "code", 20) });
  return { confirmed: true };
}
export async function resendConfirmation(input: Record<string, unknown>) {
  await cognitoRequest("ResendConfirmationCode", { Username: emailValue(input.email) });
  return { sent: true };
}
export async function login(input: Record<string, unknown>) {
  const result = await cognitoRequest("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: emailValue(input.email), PASSWORD: passwordValue(input.password) },
  });
  return tokenResponse(result);
}
export async function refreshSession(input: Record<string, unknown>) {
  const refreshToken = requiredText(input.refreshToken, "refreshToken", 8192);
  const result = await cognitoRequest("InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH", AuthParameters: { REFRESH_TOKEN: refreshToken },
  });
  const tokens = tokenResponse(result);
  return { ...tokens, refreshToken: undefined };
}
export async function startPasswordReset(input: Record<string, unknown>) {
  await cognitoRequest("ForgotPassword", { Username: emailValue(input.email) });
  return { sent: true };
}
export async function completePasswordReset(input: Record<string, unknown>) {
  await cognitoRequest("ConfirmForgotPassword", {
    Username: emailValue(input.email), ConfirmationCode: requiredText(input.code, "code", 20),
    Password: passwordValue(input.newPassword),
  });
  return { reset: true };
}
export async function signOut(accessToken: string) {
  if (!accessToken) throw badRequest("A valid access token is required.");
  await cognitoRequest("GlobalSignOut", { AccessToken: accessToken }, false);
  return { signedOut: true };
}
