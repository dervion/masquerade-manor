# Game balance review (2026-11-29)

Produced by `npm run balance` (scripts/balance-sim.ts) and enforced by `tests/balance.test.ts`. The strategies are scripted players, not people, so this measures the rules, not how real players behave.

```
25 guests, 500 seeded ten-guest nights per strategy

strategy                                                                                 Guardian Survivor Fallen  score  candles  accuracy
careful (inspects the missive, asks to verify and call back, follows the evidence)           100%       0%     0%    1390     5.0     100%
quick (reads the missive and asks one question)                                              100%       0%     0%    1375     5.0     100%
reader (inspects the missive, never asks a question)                                           6%      68%    26%    1027     1.6      81%
instinct (never investigates, judges on how the message looks)                                 0%      38%    62%     325     0.6      55%
suspicious of everyone (bars every guest)                                                      0%     100%     0%     360     1.0      60%
trusts everyone (admits every guest)                                                           0%       0%   100%     147     0.0      29%
coin flip                                                                                      1%      10%    90%     240     0.2      43%

Evidence reachability (impostors need tell clues, honest guests need reassuring clues):
  evidence visible in the missive with no question: 17/25
  guests with at least 2 evidence clues within 3 questions: 25/25
  difficulty 1: 7 guests (2 honest), patience 10
  difficulty 2: 10 guests (4 honest), patience 8
  difficulty 3: 8 guests (3 honest), patience 7
```

## Findings and changes
- **Before the fix**, a player who only read the missive and never asked a question reached The Guardian on every night, because every guest's evidence was underlined in the message. Questioning, the core interaction, was optional.
- **Change:** for the eight difficulty-3 guests (the last third of a night), the evidence moved out of the missive and behind questions. Each still has its tells in dialogue, and a neutral "What the message claims" clue in the missive that says a claim is not evidence. No dialogue, verdict or lesson changed; only which words in the missive are inspectable.
- **After:** reading alone reaches The Guardian in about 6% of nights; careful play (read, ask for proof, offer to call back) still reaches it in every night. Barring everyone, admitting everyone, judging by surface words and coin flips never or almost never reach it.
- Every guest yields two pieces of evidence within four questions, inside its patience (10, 8 or 7 questions).
- Every guest has authored feedback for a wrong judgment, and the reveal now says where each missed clue could have been found ("in the missive: ..." or "by choosing ...").
- Each ten-guest night has exactly 4 honest guests (35%, rounded) and escalates by difficulty; the last knock is the hardest.

## Not measured
How long a night takes a person, how hard it feels, and whether people learn the tells. No playtest with people has been run.
