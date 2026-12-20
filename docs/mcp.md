# MCP mode

`app-audit mcp` starts a stdio MCP server with two tools:

- `audit_artifact(path)`: audits an APK, AAB, or IPA and returns report JSON. A bundle is audited as uploaded, not per device.
- `get_findings(category)`: returns findings for a category from the most recent audit. If no audit has run in this session, it returns a tool error that says to call `audit_artifact` first.

## Claude Code config example

```json
{
  "mcpServers": {
    "app-audit": {
      "command": "npx",
      "args": ["app-audit", "mcp"]
    }
  }
}
```

For local development, start the client from the root of a checkout of this repository after `npm ci`:

```json
{
  "mcpServers": {
    "app-audit": {
      "command": "npm",
      "args": ["exec", "--", "tsx", "src/cli/index.ts", "mcp"]
    }
  }
}
```

The server performs static artifact analysis only and does not require a device.
