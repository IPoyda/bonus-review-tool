# ADR-0004: Money as integer minor units (cents) in the domain

- **Status:** Accepted
- **Date:** 2026-12-10

## Context

Two of the prototype's defects come from how money is handled:

- **C1.** Database drivers return `NUMERIC` and `DECIMAL` values as **strings**. In JavaScript, `+` on strings concatenates. The budget check (BR2) therefore compares strings such as `"24000.0012000"` lexicographically. `mysql2` behaves the same way as `pg`.
- **C4.** The 15% limit (BR1) is computed with floats (`salary * 0.15`). That happens to be exact for the seed salaries, but not in general.

## Decision

- **Domain.** Inside the domain, money is a `Money` value object holding an integer number of **cents**. Its operations are add, subtract and compare. Outside the database mappers, nothing does arithmetic on numbers that came from a driver.
- **Database.** Money columns stay `DECIMAL(12,2)` (`NUMERIC(12,2)` in PostgreSQL), so values remain readable in SQL tools and reports.
- **Conversion** happens only in the repository mappers:
  - Reading parses the driver's string **exactly** into cents, without any float step (`"12300.50"` → `1230050`).
  - Writing formats cents back into a decimal string.
- **API.** The API accepts and returns amounts as decimal numbers with at most 2 decimal places. Validation (zod) rejects anything else (BR3).
- **BR1 without division or rounding:** `amountCents * 100 <= baseSalaryCents * 15`.
- **BR2 in cents:** the team total is summed in cents, and the comparison with the budget is inclusive.
- **Range.** Cents fit in JavaScript's safe-integer range (up to about 9×10¹³ dollars). Values beyond `DECIMAL(12,2)` are rejected at validation.

## Consequences

- Rule checks are exact and do not depend on how either driver represents decimals. This is a precondition for the dual-database setup in ADR-0002.
- Every money boundary (DTO, mapper, CSV) needs a conversion, and each one is unit-tested, including edge cases: `0`, `0.01`, exactly 15%, exactly the budget, and more than 2 decimal places.

## Alternatives considered

- **Decimal library** (decimal.js, big.js). Correct, but heavier than needed for two-decimal currency, and easy to mix accidentally with plain numbers.
- **`decimalNumbers: true` in `mysql2`, plus a numeric type parser in `pg`.** This turns decimals back into floats, which brings back the C4 problem.
- **Integer cents columns in the database.** Possible, since there is no data to migrate. Rejected so that the database stays readable for humans; it buys no extra correctness.
