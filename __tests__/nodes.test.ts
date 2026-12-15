/**
 * The five nodes and the MentionFox credential as n8n loads them: what n8n's verification scan asks of
 * them (usableAsTool, NodeConnectionTypes, an Operation with an action label, n8n error classes) and
 * what one execution sends, against a faked HTTP helper. No network, no key, nothing is charged.
 */
import * as fs from 'fs';
import * as path from 'path';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { MentionFox } from '../nodes/MentionFox/MentionFox.node';
import { MentionFoxApi } from '../credentials/MentionFoxApi.credentials';

const NODES = [new MentionFox()];
const node = { id: '1', name: 'Node', type: 'x', typeVersion: 1, position: [0, 0] as [number, number], parameters: {} };

/** A fake IExecuteFunctions: parameters per item, a recorded HTTP helper, optional continueOnFail. */
function ctx(items: Record<string, unknown>[], answer: (options: any) => { statusCode: number; body: unknown }, continueOnFail = false) {
	const calls: any[] = [];
	const self: any = {
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, i: number, fallback?: unknown) => (name in items[i] ? items[i][name] : fallback),
		getNode: () => node,
		continueOnFail: () => continueOnFail,
		getCredentials: async () => ({ apiKey: 'never-sent-by-the-node' }),
		helpers: {
			httpRequestWithAuthentication: async (cred: string, options: any) => {
				calls.push({ cred, options });
				const a = answer(options);
				// The FoxAPIs helper asks for the body only; the MentionFox one for the full response.
				return options.returnFullResponse ? { ...a, headers: {} } : a.body;
			},
		},
	};
	return { self, calls };
}

describe('what the verification scan asks of every node', () => {
	it.each(NODES.map((n) => [n.description.name, n]))('%s: usable as a tool, Main connections, an Operation with action labels', (_name, n) => {
		const d = n.description;
		expect(d.usableAsTool).toBe(true);
		expect(d.inputs).toEqual([NodeConnectionTypes.Main]);
		expect(d.outputs).toEqual([NodeConnectionTypes.Main]);
		const ops = d.properties.filter((p) => p.name === 'operation');
		expect(ops.length).toBeGreaterThan(0);
		for (const op of ops) for (const o of op.options as any[]) expect(typeof o.action).toBe('string');
	});
	it('no source file speaks a protocol envelope', () => {
		const files = ['nodes/MentionFox/GenericFunctions.ts', 'nodes/MentionFox/MentionFox.node.ts', 'nodes/MentionFox/toolCalls.ts', 'credentials/MentionFoxApi.credentials.ts'];
		for (const f of files) {
			const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
			expect(src).not.toMatch(/jsonrpc\s*:/);
			expect(src).not.toMatch(/method\s*:\s*['"](tools\/(call|list)|initialize)['"]/);
			expect(src).not.toMatch(/mentionfox\.com\/mcp/);
		}
	});
	it('still ships the T4056 icon files', () => {
		for (const f of ['nodes/MentionFox/icons/mentionfox.svg', 'credentials/mentionfox.svg']) {
			expect(fs.statSync(path.join(__dirname, '..', f)).size).toBe(1649);
		}
		expect(new MentionFox().description.icon).toEqual({ light: 'file:icons/mentionfox.svg', dark: 'file:icons/mentionfox.svg' });
	});
});

describe('MentionFox credential', () => {
	const c = new MentionFoxApi();
	it('tests the key with a free GET /api/v1/me and needs ok in the answer', () => {
		expect(c.test.request).toMatchObject({ baseURL: 'https://mentionfox.com/api/v1', url: '/me', method: 'GET' });
		expect((c.test.request as any).body).toBeUndefined();
		expect(c.test.rules?.[0]).toMatchObject({ type: 'responseSuccessBody', properties: { key: 'ok', value: undefined } });
	});
	it('sends the key as a Bearer header and has no endpoint field any more', () => {
		expect((c.authenticate as any).properties.headers.Authorization).toBe('=Bearer {{$credentials.apiKey}}');
		expect(c.properties.map((p) => p.name)).toEqual(['apiKey']);
	});
});

describe('MentionFox node execution', () => {
	const mf = new MentionFox();
	it('one item, one POST to the operation, the answer as the item', async () => {
		const { self, calls } = ctx([{ resource: 'subject', operation: 'snapshot', subject: 'Acme Corp', subject_type: 'company' }], () => ({ statusCode: 200, body: { subject: 'Acme Corp', red_flags: [] } }));
		const out = await mf.execute.call(self);
		expect(calls).toHaveLength(1);
		expect(calls[0].cred).toBe('mentionFoxApi');
		expect(calls[0].options.url).toBe('https://mentionfox.com/api/v1/get_snapshot');
		expect(calls[0].options.body).toMatchObject({ subject: 'Acme Corp', subject_type: 'company' });
		expect(out).toEqual([[{ json: { subject: 'Acme Corp', red_flags: [] }, pairedItem: { item: 0 } }]]);
	});
	it('each item is its own call', async () => {
		const { self, calls } = ctx([
			{ resource: 'person', operation: 'enrich', name: 'Jane Doe', company: 'Acme' },
			{ resource: 'research', operation: 'recent', limit: 5 },
		], (o) => ({ statusCode: 200, body: { url: o.url } }));
		const out = await mf.execute.call(self);
		expect(calls.map((c) => c.options.url)).toEqual(['https://mentionfox.com/api/v1/enrich_person', 'https://mentionfox.com/api/v1/get_my_recent_research']);
		expect(out[0]).toHaveLength(2);
	});
	it('an empty required field stops the item before anything is sent', async () => {
		const { self, calls } = ctx([{ resource: 'mentions', operation: 'scan', topic: '' }], () => ({ statusCode: 200, body: {} }));
		const err: any = await mf.execute.call(self).catch((e) => e);
		expect(err).toBeInstanceOf(NodeOperationError);
		expect(calls).toHaveLength(0);
	});
	it('a refusal surfaces as a NodeApiError with the HTTP code and MentionFox\'s message', async () => {
		const { self } = ctx([{ resource: 'buyers', operation: 'find', url: 'https://example.com' }], () => ({ statusCode: 402, body: { error: { status: 402, code: 'out_of_credits', message: "You're out of credits." } } }));
		const err: any = await mf.execute.call(self).catch((e) => e);
		expect(err).toBeInstanceOf(NodeApiError);
		expect(String(err.httpCode)).toBe('402');
		expect(err.message).toBe("You're out of credits.");
	});
	it('with Continue On Fail the error becomes the item and the run goes on', async () => {
		const { self } = ctx([
			{ resource: 'followUp', operation: 'draft', lead: 'jane@acme.test' },
			{ resource: 'followUp', operation: 'draft', lead: 'joe@acme.test' },
		], (o) => (o.body.lead === 'jane@acme.test' ? { statusCode: 429, body: { error: { message: 'Rate limit exceeded' } } } : { statusCode: 200, body: { drafts: [] } }), true);
		const out = await mf.execute.call(self);
		expect(out[0]).toEqual([
			{ json: { error: 'Rate limit exceeded' }, pairedItem: { item: 0 } },
			{ json: { drafts: [] }, pairedItem: { item: 1 } },
		]);
	});
});

describe('0.3.3: what n8n review asks (one node, optional fields in collections)', () => {
	const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
	it('the package registers one node and one credential, and no foxApisApi (n8n-nodes-foxapis owns that name)', () => {
		expect(pkg.n8n.nodes).toEqual(['dist/nodes/MentionFox/MentionFox.node.js']);
		expect(pkg.n8n.credentials).toEqual(['dist/credentials/MentionFoxApi.credentials.js']);
		expect(fs.existsSync(path.join(__dirname, '..', 'nodes', 'FoxApis'))).toBe(false);
	});
	it('every top-level field is required, a selector, Limit, or a collection', () => {
		const ok = new Set(['resource', 'operation', 'limit']);
		for (const p of new MentionFox().description.properties) {
			if (ok.has(p.name) || p.type === 'collection') continue;
			expect([p.name, p.required]).toEqual([p.name, true]);
		}
	});
	it('the source writes the fields as plain objects, so the lint rule can see them', () => {
		const src = fs.readFileSync(path.join(__dirname, '..', 'nodes/MentionFox/MentionFox.node.ts'), 'utf8');
		expect(src).not.toMatch(/\bprop\(\{/);
	});
	it('each Limit says what the server returns at most (the n8n lint wants default 50 and no maxValue)', () => {
		const limits = new MentionFox().description.properties.filter((p) => p.name === 'limit');
		expect(limits.map((p) => [p.displayOptions?.show?.resource?.[0], p.default, p.hint])).toEqual([
			['buyers', 50, 'MentionFox returns at most 10 per run.'],
			['research', 50, 'MentionFox returns at most 50.'],
		]);
	});
});

describe('0.3.3 collections at run time', () => {
	const mf = new MentionFox();
	const ok = () => ({ statusCode: 200, body: {} });
	it('values in Additional Fields are sent', async () => {
		const { self, calls } = ctx([
			{ resource: 'subject', operation: 'snapshot', subject: 'Jane Doe', subject_type: 'executive', subjectFields: { company: 'Acme', new_report: true } },
			{ resource: 'person', operation: 'sourceCheck', input: 'pitch', sourceCheckFields: { name: 'Jane', title: 'CFO', employer: 'Acme' } },
			{ resource: 'person', operation: 'dossier', identifyBy: 'name', name: 'Jane Doe', dossierOptions: { format: 'full', refresh: true, company: 'Acme' } },
			{ resource: 'buyers', operation: 'find', url: 'https://example.com', days: 90, limit: 5, buyerFilters: { state: 'ca', trigger_types: 'raise, hire' } },
			{ resource: 'mentions', operation: 'scan', topic: 'Acme', hours_back: 6, mentionOptions: { sources: 'reddit,news' } },
		], ok);
		await mf.execute.call(self);
		expect(calls.map((c) => c.options.body)).toEqual([
			{ subject: 'Jane Doe', subject_type: 'executive', company: 'Acme', new_report: true },
			{ input: 'pitch', name: 'Jane', title: 'CFO', employer: 'Acme' },
			{ name: 'Jane Doe', company: 'Acme', format: 'full', refresh: true },
			{ url: 'https://example.com', days: 90, limit: 5, state: 'CA', trigger_types: ['raise', 'hire'] },
			{ topic: 'Acme', hours_back: 6, sources: ['reddit', 'news'] },
		]);
	});
	it('a workflow saved with 0.3.2 (fields at the top level) still sends them', async () => {
		const { self, calls } = ctx([
			{ resource: 'subject', operation: 'snapshot', subject: 'Jane Doe', subject_type: 'executive', company: 'Acme' },
			{ resource: 'person', operation: 'sourceCheck', input: 'pitch', name: 'Jane', employer: 'Acme' },
		], ok);
		await mf.execute.call(self);
		expect(calls[0].options.body).toMatchObject({ company: 'Acme' });
		expect(calls[1].options.body).toMatchObject({ name: 'Jane', employer: 'Acme' });
	});
	it('Identify By Person ID sends the ID', async () => {
		const { self, calls } = ctx([{ resource: 'person', operation: 'enrich', identifyBy: 'personId', person_id: 'p_123' }], ok);
		await mf.execute.call(self);
		expect(calls[0].options.body).toEqual({ person_id: 'p_123' });
	});
});
