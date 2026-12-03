/**
 * The MCP transport (mentionFoxMcpCall), against a faked n8n helper: the request it builds, how it reads the answer, and how it fails.
 * A call against the real server is in the T3762 report (made from the database, never from this suite).
 */
import { mentionFoxMcpCall } from '../nodes/MentionFox/GenericFunctions';

function fake(answer: unknown, fail?: Error) {
	const calls: any[] = [];
	const self: any = {
		getNode: () => ({ name: 'MentionFox', type: 'n8n-nodes-mentionfox.mentionFox', typeVersion: 1, position: [0, 0], parameters: {} }),
		helpers: {
			httpRequestWithAuthentication: async (cred: string, options: any) => {
				calls.push({ cred, options });
				if (fail) throw fail;
				return answer;
			},
		},
	};
	return { self, calls };
}
const ok = (text: string, isError = false) => ({ jsonrpc: '2.0', id: 'x', result: { content: [{ type: 'text', text }], isError } });

describe('mentionFoxMcpCall', () => {
	it('builds a JSON-RPC 2.0 tools/call request to /mcp with the credential', async () => {
		const { self, calls } = fake(ok('{"a":1}'));
		await mentionFoxMcpCall.call(self, 'get_my_recent_research', { limit: 3 });
		expect(calls[0].cred).toBe('mentionFoxApi');
		expect(calls[0].options.url).toBe('https://mentionfox.com/mcp');
		expect(calls[0].options.method).toBe('POST');
		expect(calls[0].options.body).toMatchObject({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'get_my_recent_research', arguments: { limit: 3 } } });
		expect(JSON.stringify(calls[0].options)).not.toMatch(/Bearer/i); // the credential adds the key, never this file
	});
	it('parses content[0].text as JSON', async () => {
		const { self } = fake(ok('{"people":[{"name":"Jane"}]}'));
		expect(await mentionFoxMcpCall.call(self, 'enrich_person', { name: 'Jane' })).toEqual({ people: [{ name: 'Jane' }] });
	});
	it('falls back to { text } when the answer is not JSON', async () => {
		const { self } = fake(ok('A short brief, in words.'));
		expect(await mentionFoxMcpCall.call(self, 'get_snapshot', {})).toEqual({ text: 'A short brief, in words.' });
	});
	it('throws on a JSON-RPC error and names the tool', async () => {
		const { self } = fake({ jsonrpc: '2.0', id: 'x', error: { code: -32001, message: 'Invalid key' } });
		await expect(mentionFoxMcpCall.call(self, 'scan_for_mentions', {})).rejects.toThrow(/scan_for_mentions/);
	});
	it('throws when the tool reports isError', async () => {
		const { self } = fake(ok('Not enough credits', true));
		await expect(mentionFoxMcpCall.call(self, 'get_full_report', {})).rejects.toThrow(/isError/);
	});
	it('throws when the request itself fails', async () => {
		const { self } = fake(null, new Error('ECONNRESET'));
		await expect(mentionFoxMcpCall.call(self, 'find_buyers_now', {})).rejects.toThrow(/find_buyers_now/);
	});
});
