/**
 * The MentionFox REST client (mentionFoxApiRequest), against a faked n8n helper: the request it builds,
 * how it reads the answer, and how it fails. No network, no key, nothing is charged.
 */
import { NodeApiError } from 'n8n-workflow';
import { mentionFoxApiRequest, MENTIONFOX_API_BASE } from '../nodes/MentionFox/GenericFunctions';

const node = { id: '1', name: 'MentionFox', type: 'n8n-nodes-mentionfox.mentionFox', typeVersion: 1, position: [0, 0] as [number, number], parameters: {} };

function fake(statusCode: number, body: unknown, fail?: Error) {
	const calls: any[] = [];
	const self: any = {
		getNode: () => node,
		helpers: {
			httpRequestWithAuthentication: async (cred: string, options: any) => {
				calls.push({ cred, options });
				if (fail) throw fail;
				return { statusCode, body, headers: {} };
			},
		},
	};
	return { self, calls };
}

describe('mentionFoxApiRequest', () => {
	it('POSTs the inputs as plain JSON to /api/v1/<operation> with the credential', async () => {
		const { self, calls } = fake(200, { items: [] });
		await mentionFoxApiRequest.call(self, 'get_my_recent_research', { limit: 3 });
		expect(MENTIONFOX_API_BASE).toBe('https://mentionfox.com/api/v1');
		expect(calls[0].cred).toBe('mentionFoxApi');
		expect(calls[0].options.url).toBe('https://mentionfox.com/api/v1/get_my_recent_research');
		expect(calls[0].options.method).toBe('POST');
		expect(calls[0].options.body).toEqual({ limit: 3 });
		expect(calls[0].options.json).toBe(true);
		expect(calls[0].options.returnFullResponse).toBe(true);
		expect(calls[0].options.ignoreHttpStatusErrors).toBe(true);
		const sent = JSON.stringify(calls[0].options);
		expect(sent).not.toMatch(/Bearer/i); // the credential adds the key, never this file
		expect(sent).not.toMatch(/jsonrpc|tools\/call|\/mcp/); // plain REST, no protocol envelope
	});
	it('returns the result object as it came', async () => {
		const { self } = fake(200, { people: [{ name: 'Jane' }] });
		expect(await mentionFoxApiRequest.call(self, 'enrich_person', { name: 'Jane' })).toEqual({ people: [{ name: 'Jane' }] });
	});
	it('reads a JSON string body, a list and plain text', async () => {
		expect(await mentionFoxApiRequest.call(fake(200, '{"a":1}').self, 'x', {})).toEqual({ a: 1 });
		expect(await mentionFoxApiRequest.call(fake(200, [1, 2]).self, 'x', {})).toEqual({ items: [1, 2] });
		expect(await mentionFoxApiRequest.call(fake(200, 'A short brief, in words.').self, 'x', {})).toEqual({ text: 'A short brief, in words.' });
	});
	it('hands back a pick-one answer as data, not as a failure', async () => {
		const pick = { status: 'needs_disambiguation', choices: [{ id: 'c1' }, { id: 'c2' }] };
		expect(await mentionFoxApiRequest.call(fake(200, pick).self, 'get_snapshot', { subject: 'Mercury' })).toEqual(pick);
	});
	it.each([
		[401, 'unauthorized', 'Key refused: this key was revoked on 2026-12-01.'],
		[402, 'out_of_credits', "You're out of credits (this action needs 5, you have 0)."],
		[403, 'plan_required', 'This tool requires the Pro plan or higher.'],
		[404, 'unknown_operation', 'Unknown operation: nope.'],
		[429, 'rate_limited', 'Rate limit exceeded (30 calls/min).'],
		[502, 'operation_failed', 'subject is required'],
		[504, 'timeout', 'The operation took too long and was stopped.'],
	])('turns HTTP %i into a NodeApiError with MentionFox\'s own message', async (status, code, message) => {
		const { self } = fake(status, { error: { status, code, message, upgrade_url: 'https://mentionfox.com/pricing' } });
		const err: any = await mentionFoxApiRequest.call(self, 'get_snapshot', {}).catch((e) => e);
		expect(err).toBeInstanceOf(NodeApiError);
		expect(err.message).toBe(message);
		expect(String(err.httpCode)).toBe(String(status));
		expect(err.description).toBe('Plans and credits: https://mentionfox.com/pricing');
	});
	it('names the operation when an error answer has no message', async () => {
		const err: any = await mentionFoxApiRequest.call(fake(500, '').self, 'find_buyers_now', {}).catch((e) => e);
		expect(err).toBeInstanceOf(NodeApiError);
		expect(err.message).toMatch(/500.*find_buyers_now/);
	});
	it('throws a NodeApiError when the request itself fails', async () => {
		const err: any = await mentionFoxApiRequest.call(fake(0, null, new Error('ECONNRESET')).self, 'find_buyers_now', {}).catch((e) => e);
		expect(err).toBeInstanceOf(NodeApiError);
		expect(err.message).toMatch(/find_buyers_now/);
	});
});
