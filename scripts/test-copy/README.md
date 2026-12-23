# I Get It Done test copy kit

Runs a safe, local copy of the I Get It Done backend for testing. It never
touches live data, voice providers or payments.

## Run it
```bash
bash scripts/test-copy/setup.sh
```
The API runs at http://localhost:8074. Test logins are in `test-accounts.txt`
(private).

Stop it: `bash scripts/test-copy/stop.sh`

## What it does
- Starts a throwaway **local** Postgres with `embedded-postgres` (zero cost), or
  uses `TESTCOPY_DATABASE_URL` if it points at localhost (anything else is
  refused so live data is never touched).
- Writes `.env.testcopy` (gitignored, owner-only) with a random `JWT_SECRET` and
  blank voice-provider and payment keys, so transcription and billing stay off.
  `NODE_ENV=production`.
- Pushes the schema, builds the API, starts it, and creates two fake users
  (`usera`, `userb` @igid-test.dev).

## No code changes
The backend boots off-platform as-is, so this kit is scripts and config only.
`embedded-postgres` installs with `--no-save`, so package.json is untouched.
