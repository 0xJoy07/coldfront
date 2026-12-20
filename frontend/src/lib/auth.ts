const env = (import.meta as ImportMeta & { env?: { VITE_API_BASE_URL?: string } }).env
const API_BASE_URL = (env?.VITE_API_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const ID_TOKEN_KEY = "blanket-run.id-token";
const ACCESS_TOKEN_KEY = "blanket-run.access-token";
const REFRESH_TOKEN_KEY = "blanket-run.refresh-token";

type ApiEnvelope<T> = { data: T; error?: { code: string; message: string } };
class ApiError extends Error { constructor(message:string,public readonly status:number){super(message)} }
export type UserRole = "VOLUNTEER" | "SHELTER_MANAGER" | "COLLECTION_MANAGER" | "ADMIN" | "DONOR";
export type UserProfile = {
  userId:string;email:string;displayName:string;phone?:string;role:UserRole;organizationId?:string;
  accountStatus:"ACTIVE"|"PENDING_REVIEW"|"DISABLED";
  onboardingStatus:"NOT_STARTED"|"PENDING_REVIEW"|"APPROVED"|"REJECTED";
  serviceRegionId?:string;createdAt:string;updatedAt:string;
};
export type IdentityResponse = {identity:{userId:string;username?:string;email?:string};profile:UserProfile|null};
type Tokens = {idToken:string;accessToken:string;refreshToken?:string;expiresIn?:number};
export type Challenge = { challenge: 'SOFTWARE_TOKEN_MFA'; session: string; username: string };
let generation = 0;
let pending: Promise<string> | undefined;

function saveTokens(tokens:Tokens){
  if (!tokens.idToken || !tokens.accessToken) throw new Error('Incomplete session. Sign in again.');
  if (!tokens.refreshToken) sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  sessionStorage.setItem(ID_TOKEN_KEY,tokens.idToken);sessionStorage.setItem(ACCESS_TOKEN_KEY,tokens.accessToken);
  if(tokens.refreshToken)sessionStorage.setItem(REFRESH_TOKEN_KEY,tokens.refreshToken);
}
function clearTokens(){
  generation++;
  pending = undefined;
  sessionStorage.removeItem(ID_TOKEN_KEY);sessionStorage.removeItem(ACCESS_TOKEN_KEY);sessionStorage.removeItem(REFRESH_TOKEN_KEY);
}
export function hasSession(){return Boolean(sessionStorage.getItem(ID_TOKEN_KEY))}
async function rawRequest<T>(path:string,init:RequestInit,token?:string):Promise<T>{
  const headers=new Headers(init.headers);
  if(init.body&&!headers.has('content-type'))headers.set('content-type','application/json');
  if(token)headers.set('authorization',`Bearer ${token}`);
  const response=await fetch(`${API_BASE_URL}${path}`,{signal: AbortSignal.timeout(15000),...init,headers,cache:'no-store',credentials:'omit',redirect:'error'});
  const payload=await response.json().catch(()=>({})) as ApiEnvelope<T>;
  if(!response.ok)throw new ApiError(payload.error?.message||`Request failed (${response.status}).`,response.status);
  return payload.data;
}
async function renew(version: number) {
  const refreshToken = sessionStorage.getItem(REFRESH_TOKEN_KEY);
  if (!refreshToken) {
    clearTokens();
    throw new ApiError('Session expired. Sign in again.', 401);
  }
  try {
    const tokens = await authPost<Tokens>('refresh', { refreshToken });
    if (version !== generation) throw new ApiError('Session changed.', 401);
    saveTokens({ ...tokens, refreshToken: tokens.refreshToken ?? refreshToken });
    return tokens.idToken;
  } catch (error) {
    if (version === generation && error instanceof ApiError && [400, 401, 403].includes(error.status)) clearTokens();
    throw error;
  } finally {
    if (version === generation) pending = undefined;
  }
}

export async function request<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
  const version = generation;
  const token = authenticated ? sessionStorage.getItem(ID_TOKEN_KEY) : null;
  try {
    return await rawRequest<T>(path, init, token ?? undefined);
  } catch (error) {
    if (!token || version !== generation || !(error instanceof ApiError) || error.status !== 401) throw error;
    const current = sessionStorage.getItem(ID_TOKEN_KEY);
    if (!current) throw error;
    const next = current === token ? await (pending ??= renew(version)) : current;
    if (version !== generation) throw error;
    return rawRequest<T>(path, init, next);
  }
}

function authPost<T>(action: string, input: object) {
  return rawRequest<T>('/v1/auth/' + action, { method: 'POST', body: JSON.stringify(input) });
}
export const forgotPassword = (email: string) => authPost('forgot-password', { email });
export const resetPassword = (email: string, code: string, newPassword: string) =>
  authPost('reset-password', { email, code, newPassword });

export async function registerAccount(input:{email:string;password:string;displayName:string;phone?:string}){
  return request<{userSub:string;userConfirmed:boolean;delivery?:unknown}>('/v1/auth/register',{method:'POST',body:JSON.stringify(input)},false);
}
export async function confirmAccount(email:string,code:string){
  return request<{confirmed:boolean}>('/v1/auth/confirm',{method:'POST',body:JSON.stringify({email,code})},false);
}
export async function resendConfirmation(email:string){
  return request<{sent:boolean}>('/v1/auth/resend-code',{method:'POST',body:JSON.stringify({email})},false);
}
export async function login(email: string, password: string, challenge?: Challenge) {
  clearTokens();
  const version = generation;
  const input = challenge ? { ...challenge, code: password } : { email, password };
  const result = await authPost<Tokens | Challenge>('login', input);
  if (version !== generation) throw new Error('Session changed.');
  if ('challenge' in result) return result;
  saveTokens(result);
}

export async function getMe(){return request<IdentityResponse>('/v1/me')}
export async function submitOnboarding(input:Record<string,unknown>){
  return request<UserProfile>('/v1/onboarding',{method:'POST',body:JSON.stringify(input)});
}
export async function updateMyProfile(input:{displayName?:string;phone?:string}){
  return request<UserProfile>('/v1/me',{method:'PATCH',body:JSON.stringify(input)});
}
export async function logout(){
  const accessToken=sessionStorage.getItem(ACCESS_TOKEN_KEY);
  clearTokens();
  if (accessToken) await rawRequest('/v1/auth/logout', { method: 'POST' }, accessToken);
}
