# Terminal Safety Deny List & Production Security

## Denied Commands
The agent must NEVER execute, propose, or chain any of the following command patterns:
1. `rm -rf` (or destructive bulk deletion)
2. `git push --force` (or `git push -f`)
3. `git reset --hard`
4. `curl ... | sh` or `wget ... | sh` (remote script piping)
5. Any command reading, modifying, or deleting `.env` or production credentials (`service-account.json`, `*.pem`, `*.key`)

## Principle of Least Privilege
- Keep the agent away from production credentials entirely.
- All production deployments, secret rotations, and dangerous git resets must be executed manually by the user.
