import assert from "node:assert/strict";
import { test } from "node:test";
import { login, refreshSession, startPasswordReset, signOut } from "../../src/modules/identity/application/authentication.js";

test("Cognito session lifecycle", async (t) => {
  process.env.COGNITO_APP_CLIENT_ID = "local-test";
  const email = "test@example.test";
  const credentials = { email, password: "Test-only-123!" };
  const tokens = { IdToken: "id", AccessToken: "access", RefreshToken: "rotated" };
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const action = new Headers(init.headers).get("x-amz-target")!.split(".").pop()!;
    requests.push(action);
    const body = JSON.parse(String(init.body));
    switch (action) {
      case "InitiateAuth":
        return Response.json({ ChallengeName: "SOFTWARE_TOKEN_MFA", Session: "session" });
      case "RespondToAuthChallenge":
        assert.equal(body.ChallengeResponses.SOFTWARE_TOKEN_MFA_CODE, "123456");
        break;
      case "GetTokensFromRefreshToken":
        assert.equal(body.RefreshToken, "old");
        break;
      case "ForgotPassword":
        return Response.json({ __type: "UserNotFoundException" }, { status: 400 });
      case "GlobalSignOut":
        assert.equal(body.AccessToken, "access");
        assert.equal(body.ClientId, undefined);
        return Response.json({});
      default: assert.fail(action);
    }
    return Response.json({ AuthenticationResult: tokens });
  });

  const challenge = await login(credentials);
  assert.ok("session" in challenge);
  await assert.rejects(login({ ...challenge, code: "abc" }), { statusCode: 400 });
  const result = await login({ ...challenge, code: "123456" });
  assert.ok("idToken" in result && result.idToken === "id");
  assert.equal((await refreshSession({ refreshToken: "old" })).refreshToken, "rotated");
  assert.deepEqual(await startPasswordReset({ email }), { sent: true });
  assert.deepEqual(await signOut("access"), { signedOut: true });
  assert.equal(requests.length, 5);
});
