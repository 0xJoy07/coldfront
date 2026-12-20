# Blanket Run — Matching Engine

The first matching milestone is a read-only rules-based candidate finder.

## Local test

From `backend/`:

```powershell
npm run test:integration:matching
```

Optional environment variables:

- `MATCH_REGION_ID`: region to search (default `KOLKATA-CENTRAL`)
- `MATCH_CATEGORY`: `BLANKET` or `JACKET` (default: both)
- `MATCH_MAX_DISTANCE_KM`: maximum collection-point-to-shelter distance (default `50`)

## Rules

1. Query available bundles and open needs from the `byRegionCategoryStatus` GSI.
2. Require the same region and category.
3. Require bundle quantity to be no greater than the need's remaining quantity.
4. Require an active shelter with valid coordinates.
5. Calculate straight-line distance with the Haversine formula and enforce the configured radius.
6. Rank candidates by priority (CRITICAL, HIGH, MEDIUM, LOW), then distance, then `neededBy`.

The result is a list of candidate bundle/need pairs. It is not an allocation: this operation does not write to DynamoDB or reserve inventory. The claim transaction must revalidate bundle status and need version because GSI reads are eventually consistent and data can change after matching.
