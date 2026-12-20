import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sam = readFileSync(new URL("../template.yaml", import.meta.url), "utf8");
const cognito = readFileSync(new URL("../cognito.yaml", import.meta.url), "utf8");
const dynamodb = readFileSync(new URL("../dynamodb.yaml", import.meta.url), "utf8");

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing section: ${start}`);
  const to = source.indexOf(end, from + start.length);
  return source.slice(from, to === -1 ? undefined : to);
}

// API authentication: all routes default to Cognito JWT; public exceptions are explicit.
assert.match(sam, /DefaultAuthorizer:\s*CognitoJwtAuthorizer/);
assert.match(sam, /JwtConfiguration:[\s\S]*?issuer:[\s\S]*?audience:/);
const publicRoutes = ["/health", "/v1/auth/register", "/v1/auth/confirm", "/v1/auth/resend-code",
  "/v1/auth/login", "/v1/auth/refresh", "/v1/auth/forgot-password", "/v1/auth/reset-password"];
for (const route of publicRoutes) {
  assert.ok(sam.includes(`Path: ${route}`), `Expected explicit public route ${route}`);
}
assert.match(sam, /Path:\s*\/v1\/\{proxy\+\}[\s\S]*?Method:\s*ANY/);

// Production operations controls.
assert.match(sam, /AccessLogSettings:[\s\S]*?DestinationArn:/);
assert.match(sam, /DefaultRouteSettings:[\s\S]*?ThrottlingBurstLimit:\s*100[\s\S]*?ThrottlingRateLimit:\s*50/);
assert.match(sam, /Tracing:\s*Active/);
assert.match(sam, /AWSXrayWriteOnlyAccess/);
assert.match(sam, /BlanketRunApiAccessLogs:[\s\S]*?RetentionInDays:\s*30/);
assert.match(sam, /BlanketRunLambdaLogs:[\s\S]*?RetentionInDays:\s*30/);
assert.match(sam, /LoggingConfig:[\s\S]*?LogFormat:\s*JSON[\s\S]*?LogGroup:\s*!Ref BlanketRunLambdaLogs/);
assert.match(sam, /LogGroupName:\s*!Sub "\/aws\/blanket-run\/lambda\/blanket-run-api-\$\{Environment\}"/);
for (const alarm of ["LambdaErrorsAlarm", "LambdaThrottlesAlarm", "LambdaHighDurationAlarm", "Api5xxAlarm"]) {
  assert.ok(sam.includes(`  ${alarm}:`), `Missing CloudWatch alarm ${alarm}`);
}
assert.match(sam, /BlanketRunAlertsTopic:[\s\S]*?AWS::SNS::Topic/);
assert.match(sam, /BlanketRunOperationsDashboard:[\s\S]*?AWS::CloudWatch::Dashboard/);

// Cognito: public app client, verified email, secure password policy and token revocation.
assert.match(cognito, /AutoVerifiedAttributes:[\s\S]*?- email/);
assert.match(cognito, /MinimumLength:\s*10/);
assert.match(cognito, /RequireUppercase:\s*true/);
assert.match(cognito, /RequireLowercase:\s*true/);
assert.match(cognito, /RequireNumbers:\s*true/);
assert.match(cognito, /RequireSymbols:\s*true/);
assert.match(cognito, /GenerateSecret:\s*false/);
assert.match(cognito, /EnableTokenRevocation:\s*true/);
assert.match(cognito, /DeletionProtection:\s*ACTIVE/);

// Business data tables should retain point-in-time recovery and server-side encryption.
// Idempotency is intentionally short-lived and has TTL instead.
const durableTables = section(dynamodb, "  UsersTable:", "  IdempotencyTable:");
const pitrCount = (durableTables.match(/PointInTimeRecoveryEnabled:\s*true/g) ?? []).length;
const encryptionCount = (durableTables.match(/SSEEnabled:\s*true/g) ?? []).length;
assert.equal(pitrCount, 6, "All six durable business tables must have point-in-time recovery.");
assert.equal(encryptionCount, 6, "All six durable business tables must enable server-side encryption.");
assert.match(dynamodb, /IdempotencyTable:[\s\S]*?TimeToLiveSpecification:[\s\S]*?Enabled:\s*true/);

assert.equal(sam.match(/^Globals:/gm)?.length, 1);
assert.match(sam, /"POST \/v1\/auth\/refresh": \{ ThrottlingBurstLimit:/);

const api = section(sam, "  BlanketRunApiFunction:", "  ReservationExpiry:");
const worker = section(sam, "  ReservationExpiry:", "  BlanketRunApiAccessLogs:");
const budget = readFileSync(new URL("../budget.yaml", import.meta.url), "utf8");
assert.doesNotMatch(sam, /DynamoDBCrudPolicy|dynamodb:(Scan|DeleteItem|BatchWriteItem|TransactWriteItems|\*)/);
assert.match(api, /ReservedConcurrentExecutions: !If \[ReserveApiCapacity, !Ref ApiConcurrency, !Ref 'AWS::NoValue'\]/);
assert.match(api, /dynamodb:BatchGetItem/);
assert.match(api, /dynamodb:ConditionCheckItem/);
const query = section(api, "Action: [dynamodb:Query]", "      Events:");
const indexes = [...query.matchAll(/\/index\/(\w+)"/g)].map(match => match[1]);
assert.deepEqual(indexes.sort(), [
  "byCollectionPoint", "byContactUser", "byManager", "byOnboardingStatus", "byRegionCategoryStatus",
  "byRegionCategoryStatus", "byShelterAndStatus", "byVolunteer",
]);
assert.doesNotMatch(worker, /COGNITO_|CORS_|blanket-run-users/);
assert.match(worker, /byReservationDeadline/);
assert.equal(worker.match(/MaximumEventAgeInSeconds: 240/g)?.length, 2);
assert.equal(dynamodb.match(/DeletionProtectionEnabled: !If \[ProtectData, true, false\]/g)?.length, 7);
assert.equal(dynamodb.match(/BillingMode: PAY_PER_REQUEST/g)?.length, 7);
assert.match(budget, /TimeUnit: MONTHLY/);
assert.deepEqual([...budget.matchAll(/Threshold: (\d+)/g)].map(match => match[1]), ["80", "100"]);
assert.doesNotMatch(sam, /identity\.sourceIp|request\.body/);
assert.match(sam, /ExpiryLogs:[\s\S]*?RetentionInDays: 30/);
for (const name of ["AccessDeniedAlarm", "ExpiryFailureAlarm"]) {
  assert.ok(sam.includes("  " + name + ":"));
}
const dashboard = sam.split("DashboardBody: !Sub |")[1].split("Outputs:")[0];
assert.equal(JSON.parse(dashboard).widgets.length, 3);
console.log("Infrastructure checks passed for authentication, logging, recovery, IAM, scaling, retries and cost alerts.");
