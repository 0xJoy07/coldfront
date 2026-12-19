export type JwtClaims = Record<string, string | undefined>;

export type HttpApiEvent = {
  version?: string;
  routeKey?: string;
  rawPath?: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  pathParameters?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  requestContext: {
    requestId?: string;
    stage?: string;
    http: { method: string; path: string };
    authorizer?: { jwt?: { claims?: JwtClaims; scopes?: string[] } };
  };
};

export type HttpApiResponse = {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded?: false;
};

export type AuthenticatedUser = {
  userId: string;
  username?: string;
  email?: string;
  claims: JwtClaims;
};
