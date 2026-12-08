import {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

/**
 * MentionFox API credential.
 *
 * Auth model (v0.2 on):
 *   Paste an API key from https://mentionfox.com/dashboard/mcp-token. Keys start with
 *   `mf_pat_`, do not expire, and keep working until you revoke them, so a
 *   workflow you build once keeps running.
 *
 *   Before v0.2 this field took a sign-in token, which expired 24 hours after it
 *   was pasted. Those tokens are still accepted, so an existing credential keeps
 *   working until it lapses; replace it with a key and the problem goes away.
 *
 * Credential test (0.3.2 on):
 *   GET https://mentionfox.com/api/v1/me. It spends nothing and answers
 *   { ok: true, key, plan, credits } for a good key; a missing, mistyped or
 *   revoked key gets HTTP 401 with the reason, which n8n shows as the test failure.
 *
 * Up to 0.3.1 this credential also had an "MCP Endpoint" field. The node now
 * calls the MentionFox REST API at a fixed address, so the field is gone; a
 * value saved by an older version is ignored.
 */
export class MentionFoxApi implements ICredentialType {
	name = 'mentionFoxApi';
	displayName = 'MentionFox API';
	// eslint-disable-next-line n8n-nodes-base/cred-class-field-documentation-url-miscased
	documentationUrl = 'https://mentionfox.com/help/n8n';
	icon = 'file:mentionfox.svg' as const;

	properties: INodeProperties[] = [
		{
			// The field name stays `apiKey` so credentials saved by v0.1.x keep
			// resolving; only what you paste into it has changed.
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'mf_pat_...',
			description:
				'Long-lived API key from https://mentionfox.com/dashboard/mcp-token (starts with mf_pat_). It does not expire and works until you revoke it.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://mentionfox.com/api/v1',
			url: '/me',
			method: 'GET',
			headers: {
				Accept: 'application/json',
			},
			json: true,
		},
		rules: [
			{
				type: 'responseSuccessBody',
				properties: {
					key: 'ok',
					value: undefined,
					message:
						'The key was read but MentionFox did not confirm it. Check that it is still active at https://mentionfox.com/dashboard/mcp-token.',
				},
			},
		],
	};
}
