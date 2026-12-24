# Credential handling and reporting

Use a different key per application and environment. Give each key the smallest scope and lifetime that covers its task. Supply it to trusted server processes only. Revoke exposed credentials immediately in [Developer API](https://veylo.run/developers).

| Task | Scope |
| --- | --- |
| Read one catalog route | Its exact path |
| Read a protected API | Its dedicated endpoint key |
| Deploy and roll back | deploy:write |
| Delete a project | deploy:admin |
| Read or edit documents | The selected collection's read or write scope |
| Create, rotate, bind or delete secrets | secrets:manage, up to 30 days |
| Fetch an application value | One read key for a single secret, up to 7 days |

A management key can replace or delete credentials across your workspace. It cannot fetch plaintext. Read grants are revoked on rotation and deletion. Never print the result of secretValue or secret_value. For CLI input use a pipe or protected file on stdin.

Signing keys are shared between Veylo and your verifier. Never send one to a browser. A signature authenticates the HTTP response. It says nothing about finality or whether underlying data is cached. For signed reads keep your clock synchronized and handle verification failures explicitly.

## Report a problem

See [Veylo security](https://veylo.run/security) for the current contact route. Request a private channel before sending technical details. Never include credentials, recovery phrases, signatures, personal information or unredacted traffic in public issues.
