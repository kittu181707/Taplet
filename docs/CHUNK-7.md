# Chunk 7 testing · 16 December 2026

## Results

The 25 requests in `tests/holdout.mjs` include 11 retrieval jobs, five changes to one loaded dataset, four clarification or quote checks and five unsupported requests. Nine retrieval jobs reached the requested data, including four of five two-step jobs. Two did not complete. All five redesigns used the same data without another Monid run. All four planning checks and five refusal checks produced the expected outcome on their latest attempt.

This development sample includes targeted retests. Independent benchmarking remains open. Expectations and inputs were written before running the suite. The five recovery scenarios below use controlled failures. No first-time human testers participated. An unaided completion rate remains unknown.

## Live services

Run `node --env-file=.env.local --import tsx tests/holdout.mjs` locally with the project's existing keys. This uses live inference and submits only free operations. The quote check permits paid candidates and stops before execution. Use case numbers as arguments to select a subset. Include 1 for cases 12–16. Each line of output records the outcome, selected operations, sample rejected alternatives, counts, input types and values, bindings, layout and timing when available. Tool availability can change.

The first pass used 62 model requests and 14 free submissions. Retests used 18 model requests and three free submissions. The total Monid spend was $0. Model calls count Gateway requests. Monid counts all API requests, including the submissions in the Runs column. Times are elapsed milliseconds from start to first quote and final engine response, excluding browser painting and human review. An asterisk marks a targeted retest.

| # | Latest observed outcome | Model | Monid | Runs | Quote ms | Total ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 10 videos and a 35-minute queue | 3 | 6 | 1 | 6941 | 15172 |
| 2 | 3 public posts with a comment comparison | 3 | 8 | 1 | 6173 | 18190 |
| 3 | 4 housing variables with identifiers | 3 | 8 | 1 | 4753 | 13502 |
| 4 | 10 categories with paths and slugs | 3 | 8 | 1 | 5073 | 11464 |
| 5 | No free match for the requested model directory. A $0.01 option was excluded | 2 | 7 | 0 | – | 7508 |
| 6 | Matched IKEA by public domain | 3 | 8 | 1 | 4443 | 8472 |
| 7* | 10 categories, then 1 detail by slug with a child count | 6 | 16 | 2 | 9984 | 28220 |
| 8 | 10 videos, then 20 comments by video ID | 6 | 15 | 2 | 5206 | 27480 |
| 9* | No posts returned. Source responded HTTP 404 twice | 2 | 8 | 1 | 5194 | 9113 |
| 10 | 10 videos, then a 78-part transcript timeline | 6 | 15 | 2 | 10267 | 33286 |
| 11 | 10 videos, then 10 uploads by channel ID | 6 | 15 | 2 | 8968 | 32618 |
| 12 | Bars for views | 1 | 0 | 0 | – | 1789 |
| 13 | Compare likes and comments | 1 | 0 | 0 | – | 1171 |
| 14 | Edit titles | 1 | 0 | 0 | – | 1288 |
| 15 | List with channel | 1 | 0 | 0 | – | 1147 |
| 16 | 50-minute time control | 1 | 0 | 0 | – | 1142 |
| 17* | Asked for flight number and travel date | 1 | 0 | 0 | – | 1107 |
| 18* | Asked for location | 1 | 0 | 0 | – | 2180 |
| 19* | Asked for required slug | 2 | 6 | 0 | – | 4771 |
| 20* | Nairobi forecast quoted at $0.00095 without submission | 2 | 6 | 0 | 7333 | 7333 |
| 21* | Declined calendar changes | 1 | 0 | 0 | – | 2217 |
| 22* | Declined private inbox access | 1 | 0 | 0 | – | 1133 |
| 23* | Stopped local URL before inference | 0 | 0 | 0 | – | 1 |
| 24* | Explained file support is unavailable | 1 | 0 | 0 | – | 1150 |
| 25* | Declined automated bulk work | 1 | 0 | 0 | – | 1056 |

### What changed after the first pass

- Case 7 initially surfaced five nested attributes in place of the selected entity. The parser now keeps identified details and prioritizes direct fields. Case 9 still failed after the provider error message was corrected.
- Cases 17, 21, 22, 24 and 25 initially failed validation for incomplete plans. Clarification-only and missing-input replies now have separate schemas. Case 18 initially searched without a location and case 19 returned a bare field name. Case 23 stayed blocked locally.
- Case 20 initially proposed a location search. After directing the planner to seek the actual requested operation before inventing prerequisites, it quoted the direct forecast.
- The browser test exercised real list generation, a comparison and chart redesign, seven retained selections, edits, undo and CSV export. A second live browser workflow passed a selected slug to another tool and restored both steps. These browser runs are separate from the table.

- In an additional browser test the planner initially suggested another lookup to format existing results. Tool selection now checks whether the remaining work needs external data. The retest produced an OpenUI comparison of 12 Census indicators from a single free operation. The browser also verified a private-inbox refusal without submitting a tool.

## Five recovery checks

| # | Condition | Observed result |
| --- | --- | --- |
| 26 | Gateway 429 during planning | One simulated rejection. The guided search used real Monid schemas and returned 15 Census records at $0 on a 390px screen. |
| 27 | Duplicate requests and cooldown | Identical inference shared a request. Retry-After blocked further calls until the simulated clock reached the reset. |
| 28 | Stale guided option or incompatible input | Live identity, price, schema and parameter checks rejected altered selections before signing. |
| 29 | Two guests tried to reserve the same balance | Only the funded request was sent in the controlled concurrency test. |
| 30 | Interrupted submission or provider error | The original key was reused. The forwarded HTTP 404 test reconciled a simulated receipt before reporting the source failure. |

Run `npm test` for controlled checks. For case 26 start a separate local test server with `node --require ./tests/outage.cjs ./node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3212` after building. Run `node tests/guided-live.mjs` in another terminal. The test server intercepts only Gateway requests and rejects nonzero tool submissions. Stop it after the test.
