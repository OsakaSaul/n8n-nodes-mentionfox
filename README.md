# n8n-nodes-mentionfox

[![npm version](https://img.shields.io/npm/v/n8n-nodes-mentionfox.svg)](https://www.npmjs.com/package/n8n-nodes-mentionfox)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE.md)

n8n community node for [MentionFox](https://mentionfox.com/?ref=n8n): check who you are dealing with before you reply, wire money or take the meeting.

## What the MentionFox node does

One operation for each MentionFox operation. Each is a plain HTTPS call to the MentionFox REST API (`https://mentionfox.com/api/v1/<operation>`, JSON in, JSON out). Nothing is a placeholder.

| Resource | Operation | What you get |
|---|---|---|
| Snapshot or Report | Snapshot | A short brief: red flags with sources, who runs it, who funded it |
| Snapshot or Report | Order Full Report | The long written report, ending with its sources (needs a plan that includes it) |
| Person | Source Check | Claims in a pitch, name or link checked against the official lists that record them |
| Person | Enrich Person | Email, phone where there is one, profile links, current role |
| Person | Dossier | Everything on file about one person |
| Person | Compare People | Two to five people side by side |
| Buyer | Find Buyers Now | Up to 10 companies with a recent filed reason to buy from you |
| Mention | Scan | Posts, comments and articles that mention a topic, with a link and a sentiment each |
| Research | Recent Research | Your own history. Free |
| Research | Export Report | A sendable web page, print-ready page or text file |
| Follow-Up | Draft Follow-Up | Three drafts from your own lead history. Nothing is sent |

Each operation spends credits from the account the key belongs to; the node's help text and [the pricing page](https://mentionfox.com/pricing?ref=n8n) say how many. An empty required field stops the node before anything is sent.

Optional inputs (an employer, a state, platforms, dossier format) are under *Additional Fields* or *Options* on each operation. Person operations ask *Identify By*: a name, or a Person ID from an earlier result.

The FoxAPIs nodes are in their own package, [n8n-nodes-foxapis](https://www.npmjs.com/package/n8n-nodes-foxapis).

## Install

In n8n: Settings, Community Nodes, install `n8n-nodes-mentionfox`.

## Credentials

1. Sign in at [mentionfox.com](https://mentionfox.com/?ref=n8n) and create a personal key at [mentionfox.com/dashboard/mcp-token](https://mentionfox.com/dashboard/mcp-token?ref=n8n). It starts `mf_pat_`, does not expire and can be revoked at any time.
2. In n8n create a credential of type *MentionFox API* and paste the key.
3. The credential test calls `https://mentionfox.com/api/v1/me` with the key. It costs nothing.

## Ready-made workflows

Import from `templates/`:

- `01-source-check-before-you-reply.json`: Source Check a pitch, then branch on the answer
- `02-snapshot-before-a-meeting.json`: a short brief on a company or person
- `03-daily-mention-scan.json`: one scan a day for your brand
- `04-companies-with-a-reason-to-buy.json`: buyers to call now
- `05-vet-then-find-the-email.json`: contact details only for people who pass Source Check

## Develop

```
npm ci
npm run build
npm test
npm run lint
```

`nodes/MentionFox/toolCalls.ts` is the table of operations and the arguments each one sends; the unit tests check it against the eleven tools the server lists.

## Changelog

- 0.3.3: one node per package, as n8n's review asks. The four FoxAPIs nodes and the FoxAPIs API credential are removed from this package (use n8n-nodes-foxapis; its credential has the same name, so the two packages no longer clash). Optional inputs moved into Additional Fields / Options; workflows saved with 0.3.2 keep their values. Person: Identify By. Each Limit says what the server returns at most (10 buyers, 50 research rows). Light and dark icon.
- 0.3.2: every operation on the MentionFox REST API.

Licence: MIT.

---

Part of the Fox family, made by one developer: [FoxAPIs](https://foxapis.com), [FoxPlug](https://foxplug.com/?utm_source=github&utm_medium=readme&utm_campaign=n8n-nodes-mentionfox), [GetFoxChat](https://getfoxchat.com/?utm_source=github&utm_medium=readme&utm_campaign=n8n-nodes-mentionfox) and [MentionFox](https://mentionfox.com/?utm_source=github&utm_medium=readme&utm_campaign=n8n-nodes-mentionfox). Every product is listed at https://github.com/OsakaSaul/OsakaSaul .
