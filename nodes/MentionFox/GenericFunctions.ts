import {
	IExecuteFunctions,
	IHookFunctions,
	ILoadOptionsFunctions,
	IPollFunctions,
	IDataObject,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	NodeApiError,
} from 'n8n-workflow';
import type { JsonObject } from 'n8n-workflow';

/**
 * MentionFox REST API client (since 0.3.2).
 *
 * Every operation is one POST to https://mentionfox.com/api/v1/<operation> with a JSON object of
 * its inputs; the answer is the result object itself. Failures are HTTP status codes with
 *   { error: { status, code, message, upgrade_url? } }
 *   400 inputs not a JSON object · 401 no key or key refused · 402 out of credits ·
 *   403 plan or monthly cap · 404 unknown operation · 429 rate limit · 502 operation failed · 504 timed out.
 *
 * The key is added by the credential's `authenticate` block (Authorization: Bearer) through
 * httpRequestWithAuthentication; this file never reads it. Status errors are read here rather than
 * thrown by the helper, so the message MentionFox wrote reaches the n8n error panel unchanged.
 */
export const MENTIONFOX_API_BASE = 'https://mentionfox.com/api/v1';

type MentionFoxContext = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IPollFunctions;

export async function mentionFoxApiRequest(
	this: MentionFoxContext,
	operation: string,
	body: IDataObject,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method: 'POST',
		url: `${MENTIONFOX_API_BASE}/${encodeURIComponent(operation)}`,
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
		},
		body,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};

	let response: IN8nHttpFullResponse;
	try {
		response = (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'mentionFoxApi',
			options,
		)) as IN8nHttpFullResponse;
	} catch (error) {
		// The request never got an answer (network, DNS, TLS).
		throw new NodeApiError(this.getNode(), error as JsonObject, {
			message: `MentionFox could not be reached for "${operation}"`,
		});
	}

	const status = Number(response?.statusCode) || 0;
	const answer = parseBody(response?.body);

	if (status >= 400 || status === 0) {
		const err = (answer.error && typeof answer.error === 'object' ? answer.error : {}) as IDataObject;
		const message = typeof err.message === 'string' && err.message ? err.message : `MentionFox answered ${status || 'nothing'} for "${operation}"`;
		throw new NodeApiError(this.getNode(), answer as JsonObject, {
			message,
			description: typeof err.upgrade_url === 'string' ? `Plans and credits: ${err.upgrade_url}` : undefined,
			httpCode: status ? String(status) : undefined,
		});
	}

	// An answer such as status "needs_disambiguation" (pick one of several subjects) is data, not a failure.
	return answer;
}

function parseBody(body: unknown): IDataObject {
	if (body && typeof body === 'object' && !Array.isArray(body)) return body as IDataObject;
	if (Array.isArray(body)) return { items: body } as IDataObject;
	if (typeof body === 'string' && body.trim()) {
		try {
			const parsed = JSON.parse(body) as unknown;
			if (parsed && typeof parsed === 'object') return Array.isArray(parsed) ? { items: parsed } : (parsed as IDataObject);
		} catch {
			// plain text below
		}
		return { text: body };
	}
	return {};
}
