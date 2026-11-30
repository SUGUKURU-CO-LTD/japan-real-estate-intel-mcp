# Opens external MCP directory submission pages (login may be required).
$pack = (Join-Path $PSScriptRoot '..\docs\DIRECTORY-SUBMISSION-PACK.md' | Resolve-Path).Path
$copy = (Join-Path $PSScriptRoot '..\docs\external-listing-copy.md' | Resolve-Path).Path
$playbook = (Join-Path $PSScriptRoot '..\docs\listing-checklist.md' | Resolve-Path).Path

Write-Host ""
Write-Host "=== Japan Real Estate Intel (v8.0.0) — Directory Submissions ===" -ForegroundColor Cyan
Write-Host "Submission Pack: $pack"
Write-Host "Copy-paste:      $copy"
Write-Host "Checklist:       $playbook"
Write-Host ""
Write-Host "Registry:        https://registry.modelcontextprotocol.io/v0.1/servers?search=japan-real-estate-intel"
Write-Host "awesome-mcp PR:  https://github.com/punkpeye/awesome-mcp-servers/pull/6630"
Write-Host ""
Write-Host "Order: 1) Glama (glama.json + Dockerfile.glama)  2) Smithery (smithery.yaml)  3) mcp.so  4) Claude Connectors / OpenAI Apps"
Write-Host ""
Write-Host "Opening Glama first, then Smithery, mcp.so, OpenAI apps..."
Start-Process 'https://glama.ai/mcp/servers'
Start-Sleep -Milliseconds 500
Start-Process 'https://smithery.ai'
Start-Sleep -Milliseconds 500
Start-Process 'https://mcp.so/submit'
Start-Sleep -Milliseconds 500
Start-Process 'https://platform.openai.com/apps-manage'
