# MCP mode

`app-audit mcp` starts a stdio MCP server with two tools:

- `audit_artifact(path)`: audits an APK, AAB, or IPA and returns report JSON.
- `get_findings(category)`: returns findings for a category from the most recent audit.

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

For local development from this checkout:

```json
{
  "mcpServers": {
    "app-audit": {
      "command": "npm",
      "args": ["exec", "--", "tsx", "src/cli/index.ts", "mcp"],
      "cwd": "/Users/ranjitzade/Developer/Explorations/app-audit"
    }
  }
}
```

The server performs static artifact analysis only and does not require a device.
