# Production deployment, monitoring and security checklist

The application is deployed to the dev environment in ap-south-1. Do not treat that environment as production.

## Current deployment shape

- API Gateway HTTP API routes requests to one Node.js 22 Lambda. A separate scheduled Lambda releases overdue reservations.
- Cognito JWT authorizer; the authenticated Cognito sub is the user identity.
- DynamoDB Users profile is authoritative for application role and account status.
- Seven DynamoDB tables. Six durable business tables have point-in-time recovery and server-side encryption; Idempotency uses TTL.
- GitHub Actions validates backend, frontend and infrastructure. CI does not deploy to AWS.

## Operations controls added to the SAM stack

- API Gateway access logs at /aws/apigateway/blanket-run-<environment>, retained 30 days.
- Lambda logs at /aws/blanket-run/lambda/blanket-run-api-<environment>, retained 30 days.
- API Gateway default throttling: 50 requests/second, burst 100. Tune from observed traffic; this is not a capacity guarantee.
- AWS X-Ray active tracing for Lambda.
- CloudWatch alarms for Lambda errors, throttles, high duration (12 seconds), and API Gateway 5xx responses.
- CloudWatch dashboard for API requests/errors and Lambda errors/throttles/duration.
- SNS topic for alarm notifications. An email subscription must be added and confirmed manually.

Alarm thresholds are starting points. Review them after observing traffic.

## 1. Pre-deployment checks (PowerShell)

Use the existing AWS CLI profile. Never paste AWS keys, session tokens, Cognito tokens or passwords into chat or commit them to Git.

~~~powershell
cd D:\Projects\coldfront
git switch main
git pull origin main
git log -1 --oneline
aws sts get-caller-identity --profile blanket-run
aws cloudformation describe-stacks --stack-name blanket-run-backend-dev --region ap-south-1 --profile blanket-run
~~~

Confirm the AWS account ID is the intended development account. Inspect current parameters and outputs before deployment:

~~~powershell
aws cloudformation describe-stacks --stack-name blanket-run-backend-dev --region ap-south-1 --profile blanket-run --query "Stacks[0].{Status:StackStatus,Parameters:Parameters,Outputs:Outputs}"
~~~

## 2. Run local checks

~~~powershell
cd D:\Projects\coldfront\backend
npm ci
npm run typecheck
npm run test:unit:api
npm run test:unit:matching
npm run build
~~~

For DynamoDB transaction integration tests, start DynamoDB Local from the repository root:

~~~powershell
cd D:\Projects\coldfront
docker compose up -d dynamodb-local
cd backend
npm run dev:db:create
npm run test:integration:claim-race
npm run test:integration:claim-lifecycle
~~~

Run infrastructure checks from the repository root:

~~~powershell
node infrastructure/tests/production-config.test.mjs
sam validate --lint --template-file infrastructure/template.yaml
cfn-lint infrastructure/cognito.yaml infrastructure/dynamodb.yaml
~~~

These local integration tests use isolated test records in DynamoDB Local; they do not modify AWS data.

## 3. Deploy the backend operations changes

Cognito and DynamoDB schemas have not changed in this update. Do not delete or recreate those stacks.

Set the frontend origin to the exact HTTPS origin that will host the frontend. Do not use a wildcard. Use http://localhost:5173 only for local development.

~~~powershell
cd D:\Projects\coldfront
$frontendOrigin = "http://localhost:5173"
sam build --template-file infrastructure/template.yaml
sam deploy --template-file .aws-sam/build/template.yaml --stack-name blanket-run-backend-dev --region ap-south-1 --profile blanket-run --capabilities CAPABILITY_IAM --resolve-s3 --parameter-overrides Environment=dev CognitoUserPoolId=ap-south-1_6Evnwl3xY CognitoAppClientId=4patk53kst0do50lr6g1oqohj3 AllowedOrigins=$frontendOrigin
~~~

Review the CloudFormation change set before approving it. Expected changes include Lambda tracing permission/configuration, log groups, API stage access logging/throttling, alarms/dashboard and SNS topic. Stop if the change set proposes replacing the Cognito user pool or any DynamoDB table.

After deployment, verify:

~~~powershell
aws cloudformation describe-stacks --stack-name blanket-run-backend-dev --region ap-south-1 --profile blanket-run --query "Stacks[0].{Status:StackStatus,Outputs:Outputs}"
~~~

The stack should be UPDATE_COMPLETE. Confirm the API URL and alert topic ARN from outputs. Do not assume deployment succeeded until CloudFormation reports completion.

## 4. Subscribe to operational alerts

Get the AlertsTopicArn stack output and subscribe an operations email address:

~~~powershell
aws sns subscribe --topic-arn "PASTE_ALERTS_TOPIC_ARN" --protocol email --notification-endpoint "YOUR_OPERATIONS_EMAIL" --region ap-south-1 --profile blanket-run
~~~

Open the confirmation email and confirm it. Until confirmed, alarms can enter ALARM state but the email will not receive notifications.

## 5. Verify monitoring in AWS Console

Select Asia Pacific (Mumbai), ap-south-1.

1. CloudWatch -> Log groups:
   - /aws/apigateway/blanket-run-dev exists with 30-day retention.
   - /aws/blanket-run/lambda/blanket-run-api-dev exists with 30-day retention.
2. CloudWatch -> Dashboards -> blanket-run-dev:
   - API request/5xx and Lambda error/throttle/duration widgets load.
3. CloudWatch -> Alarms:
   - Four Blanket Run alarms exist. INSUFFICIENT_DATA is normal until metrics arrive.
4. X-Ray -> Traces:
   - Traces appear after making a few API requests. Review tracing cost and sampling.
5. SNS -> Topics -> blanket-run-alerts-dev -> Subscriptions:
   - Email subscription status is Confirmed.

Do not log passwords, Cognito tokens, Authorization headers, verification codes or sensitive user data. API access logs should contain request metadata only.

## 6. Cognito and API Gateway security checks

Verify:

- Cognito email verification is enabled.
- Password policy requires at least 10 characters, uppercase, lowercase, numbers and symbols.
- Browser app client has no client secret; a public SPA cannot protect one.
- Token revocation is enabled.
- API Gateway JWT issuer is the exact User Pool issuer and audience is the app client ID.
- GET /health and documented registration/confirmation/login/refresh/password-reset endpoints are the only unauthenticated application routes.
- All other /v1 routes require a valid Cognito ID token.
- API Gateway throttling is active.
- CORS allows only exact frontend origins.

The current frontend authentication flow does not implement Cognito MFA challenge handling. Do not enable mandatory User Pool MFA until the login flow supports and tests MFA challenges. Before production, provision administrator accounts out-of-band and require MFA once supported.

## 7. Manual security and live integration test plan

Use Postman or PowerShell HTTP requests with dedicated test accounts and test records. Do not perform destructive tests against real shelter inventory.

| Test | Procedure | Expected result |
|---|---|---|
| Public health | GET /health without token | 200 |
| Protected route, no token | GET /v1/me without Authorization | 401 |
| Invalid token | Malformed/expired token on /v1/me | 401 from API Gateway |
| Wrong role | Active manager calls volunteer-only matching | 403 |
| Pending account | Pending manager calls operational route | 403 |
| Disabled account | Disabled profile calls operational route | 403 |
| Admin self-registration | Onboarding role ADMIN | 400; no ADMIN profile |
| Cross-user claim access | Volunteer B picks up/cancels Volunteer A claim | 404; claim unchanged |
| Resource ownership | Manager B requests Manager A inventory/need | 404; no data disclosed |
| Invalid JSON | Malformed JSON on protected POST | 400 |
| Missing idempotency key | Claim/lifecycle request without key | 400 |
| Idempotency replay | Repeat exact operation with same key | Original result; no duplicate write |
| Idempotency mismatch | Reuse key with different payload | 409 |
| Claim race | Two volunteers claim same bundle concurrently | Exactly one succeeds |
| Demand race | Concurrent claims would exceed remaining demand | No over-allocation |
| Cancellation | Cancel RESERVED claim | CANCELLED; bundle AVAILABLE; counters restored |
| Pickup protection | Cancel IN_TRANSIT claim | 409; bundle remains IN_TRANSIT |
| Delivery protection | Cancel DELIVERED claim | 409; bundle remains DELIVERED |
| Throttling | Controlled burst against non-destructive route | Excess requests receive 429 |

Do not load-test production without an approved test plan. Capture only status codes and non-sensitive response bodies. Never share tokens.

## 8. IAM and account hardening

The development setup previously used a broad AdministratorAccess IAM identity. Treat that as temporary bootstrap access only.

Before production:

1. Enable MFA on the AWS root account. Do not create root access keys.
2. Create a dedicated deployment role for GitHub Actions or a controlled operator.
3. Restrict deployment permissions to required CloudFormation, SAM artifact bucket, Lambda, API Gateway, IAM PassRole, CloudWatch, SNS, Cognito and DynamoDB resources.
4. Restrict the Lambda execution role to the seven application tables and required X-Ray write actions. Do not grant wildcard DynamoDB access.
5. Remove AdministratorAccess from routine developer credentials after least-privilege deployment is verified.
6. Keep dev and prod resources separate. CI currently validates code; it does not deploy to AWS.
7. Use a separate production stack/environment and production Cognito pool. Do not repurpose tested dev tables or user pool as production data.

Add GitHub Actions OIDC deployment only after the AWS deployment role and trust policy are configured. Do not store long-lived AWS access keys in GitHub repository secrets.

## 9. Recovery and operational readiness

Before accepting real users:

- Verify point-in-time recovery on Users, CollectionPoints, Shelters, ShelterNeeds, InventoryBundles and Claims.
- Perform a restore exercise into separate table names; never overwrite live tables during a restore test.
- Decide who receives alarms and who responds.
- Document how to disable a compromised Cognito user, revoke sessions and disable a volunteer profile.
- Define manual reconciliation for claims stuck in RESERVED or IN_TRANSIT. Never automatically release an IN_TRANSIT bundle.
- Configure AWS Budgets and a billing alarm; application CloudWatch alarms do not detect unexpected spend.
- Review Lambda duration, memory, API throttles, DynamoDB capacity and X-Ray costs after real traffic.

## Completion criteria

Do not call production ready until:

- GitHub Actions passes backend, frontend, infrastructure validation and production configuration tests.
- SAM stack update completes successfully.
- API and Lambda logs have intended retention.
- Dashboard and alarms are visible.
- SNS email subscription is confirmed.
- Cognito/API authorization checks pass using separate test accounts.
- Manual live security/integration test results are recorded.
- IAM is least-privilege and production is isolated from dev.
- A DynamoDB recovery exercise and operational alert test are complete.

## Capacity and deployment safeguards

- Leave ApiConcurrency at 0 to omit the reservation. A positive value reserves and caps concurrent API executions. Check the regional quota and capacity used by other functions first. Set a cap from measured peak requests per second and latency with headroom. Check throttles and p95 duration after every change.
- The five-minute expiry job has a 60-second timeout. Event delivery allows two retries and the asynchronous Lambda invocation allows one. Both retry windows are 240 seconds. The next sweep rechecks overdue reservations.
- Deploy infrastructure/budget.yaml separately, once per billing scope, with MonthlyLimitUSD and AlertEmail. It measures account-wide monthly costs, including other projects. The 80% and 100% notifications do not stop spending.
- Use distinct stack names and Cognito identifiers for each environment. Set Environment to prod or production to protect all seven tables from deletion. Review the CloudFormation change set for replacements, IAM changes and origin settings. Do not proceed with unexpected table changes.
- Deploy the database first and wait for all indexes to become active. Validate the API and worker in development. Check matching, authorization, duplicate claims and reservation expiry before promoting the same build. Keep automatic rollback enabled. If a regression appears after deployment, restore the previous application template and artifact while retaining compatible tables and indexes.
- For a local matching baseline, run node --import tsx tests/performance/matching.ts from backend. The benchmark uses synthetic data and no network calls. For AWS capacity planning, separately measure API latency, throttles, Lambda concurrency and DynamoDB consumption in a dedicated development stack.

## Incident response

Subscribe the on-call address to the stack's AlertsTopicArn and confirm delivery in development. Start with 20 combined 401 and 403 responses per five minutes. Tune against normal traffic. Review gateway status, request ID, route and time before drawing conclusions about cause. Do not request passwords or tokens from users.

For high API latency, compare Lambda duration and throttles with database throttling. Revert the last deployment if the timing matches a regression. For expiry failures, check the deadline index, worker permissions and outstanding reservations. Allow the next sweep to retry before intervening. Never delete claims to release stock.

Use CloudWatch Logs Insights on the API Lambda log group for operational request counts. These include retries and do not measure unique deliveries.

~~~text
filter message.event = "api_request"
| stats count(*) as requests, pct(message.durationMs, 95) as p95 by message.operation, message.status, bin(5m)
~~~

For confirmed deliveries and quantities, use the stored claim state. The expiry worker logs released and failed counts per completed sweep.
