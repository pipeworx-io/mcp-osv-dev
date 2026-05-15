interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

interface McpToolExport {
  tools: McpToolDefinition[];
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  meter?: { credits: number };
  cost?: Record<string, unknown>;
  provider?: string;
}

/**
 * OSV.dev MCP — Google's open-source vulnerability database.
 *
 * Auth: none. Docs: https://google.github.io/osv.dev/api/
 */


const BASE = 'https://api.osv.dev/v1';
const UA = 'pipeworx-mcp-osv-dev/1.0 (+https://pipeworx.io)';

const tools: McpToolExport['tools'] = [
  {
    name: 'vulnerabilities',
    description: 'Query vulnerabilities by package (+ optional version) or git commit.',
    inputSchema: {
      type: 'object',
      properties: {
        package_name: { type: 'string' },
        ecosystem: { type: 'string', description: 'npm | PyPI | crates.io | Go | Maven | NuGet | RubyGems | Hex | Pub | Packagist | GitHub Actions | Debian:12 | etc.' },
        version: { type: 'string' },
        commit: { type: 'string', description: 'Mutually exclusive with package_name.' },
      },
    },
  },
  {
    name: 'query_batch',
    description: 'Batch query (≤1000 queries). Pass an array of {package: {name, ecosystem}, version?} or {commit}.',
    inputSchema: {
      type: 'object',
      properties: {
        queries: { type: 'array', items: { type: 'object' } },
      },
      required: ['queries'],
    },
  },
  {
    name: 'get',
    description: 'Full vulnerability record by id (CVE-…, GHSA-…, OSV-…).',
    inputSchema: {
      type: 'object',
      properties: { vuln_id: { type: 'string' } },
      required: ['vuln_id'],
    },
  },
];

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'vulnerabilities': {
      const body: Record<string, unknown> = {};
      if (args.commit) body.commit = String(args.commit);
      if (args.package_name) {
        body.package = { name: String(args.package_name) };
        if (args.ecosystem) (body.package as Record<string, string>).ecosystem = String(args.ecosystem);
      }
      if (args.version) body.version = String(args.version);
      if (Object.keys(body).length === 0) throw new Error('Pass at least package_name or commit.');
      return osvPost('/query', body);
    }
    case 'query_batch': {
      const q = args.queries;
      if (!Array.isArray(q) || q.length === 0) throw new Error('queries must be a non-empty array.');
      return osvPost('/querybatch', { queries: q });
    }
    case 'get':
      return osvGet(`/vulns/${encodeURIComponent(reqStr(args, 'vuln_id', '"CVE-2022-22965"'))}`);
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

async function osvGet(path: string): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json', 'User-Agent': UA } });
  if (res.status === 404) throw new Error('OSV: not found');
  if (!res.ok) throw new Error(`OSV: ${res.status} ${await res.text().then((t) => t.slice(0, 200))}`);
  return res.json();
}

async function osvPost(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`OSV: ${res.status} ${await res.text().then((t) => t.slice(0, 200))}`);
  return res.json();
}

function reqStr(args: Record<string, unknown>, key: string, example: string): string {
  const v = args[key];
  if (typeof v !== 'string' || !v.trim()) {
    throw new Error(`Required argument "${key}" is missing. Pass a string like ${example}.`);
  }
  return v;
}

export default { tools, callTool, meter: { credits: 1 } } satisfies McpToolExport;
