// Live helper: calls the build site's REST API as the owner (basic auth from the hackathon-kit .env).
// Never prints the credentials. Usage: node scripts/live/jira.mjs <METHOD> <path> [json body]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SITE = 'https://cg26-build.atlassian.net';
const env = Object.fromEntries(
  readFileSync('/Users/arvind/Documents/Hackathons/hackathon-kit/.env', 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')];
    }),
);
const auth = Buffer.from(`${env.FORGE_EMAIL}:${env.FORGE_API_TOKEN}`).toString('base64');

export async function jira(method, path, body) {
  const res = await fetch(SITE + path, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-ExperimentalApi': 'opt-in',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text.slice(0, 500);
  }
  return { status: res.status, json };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [method, path, body] = process.argv.slice(2);
  const r = await jira(method, path, body ? JSON.parse(body) : undefined);
  console.log(r.status);
  console.log(JSON.stringify(r.json, null, 1).slice(0, Number(process.env.MAX ?? 4000)));
}
