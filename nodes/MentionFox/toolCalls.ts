import type { IDataObject } from 'n8n-workflow';

/**
 * MentionFox offers eleven operations, each at https://mentionfox.com/api/v1/<operation> (POST, JSON in, JSON out). This table is the
 * single list of what the n8n node can do: one node operation per MentionFox operation, with the inputs it sends. Nothing here is a
 * placeholder: every operation is a real call, and an operation MentionFox does not offer is not on this list. Checked against the
 * live list on 2026-12-03.
 *
 * Kept free of n8n runtime imports (types only) so the same rules run in the unit tests.
 */

export const SUBJECT_TYPES = [
	'company', 'counterparty', 'crypto_coin', 'donor', 'executive', 'expert_witness', 'founder', 'insurance_underwriting', 'investor',
	'journalism_person', 'journalist', 'litigation_funder', 'nft_collection', 'pe_firm', 'penny_stock', 'physician', 'pre_ipo_secondary',
	'publication', 'source', 'spac_sponsor', 'specific_fund', 'vc_firm', 'wealth_advisor',
] as const;

export const REPORT_TYPES = ['dossier', 'compare', 'candidate-eval', 'influencer-eval', 'outfoxer'] as const;

export type ParamGetter = (name: string, fallback?: unknown) => unknown;

export interface ToolCall {
	tool: string;
	args: IDataObject;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const list = (v: unknown): string[] => text(v).split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
const put = (o: IDataObject, k: string, v: unknown) => { if (v !== '' && v !== undefined && v !== null && !(Array.isArray(v) && !v.length)) o[k] = v as IDataObject[string]; };

/** resource/operation -> tool. Throws on a pair that does not exist, so a stale workflow fails loudly instead of sending something else. */
export const OPERATION_TOOLS: Record<string, string> = {
	'subject/snapshot': 'get_snapshot',
	'subject/fullReport': 'get_full_report',
	'person/enrich': 'enrich_person',
	'person/dossier': 'get_dossier',
	'person/compare': 'compare_people',
	'person/sourceCheck': 'source_check',
	'buyers/find': 'find_buyers_now',
	'mentions/scan': 'scan_for_mentions',
	'research/recent': 'get_my_recent_research',
	'research/export': 'export_report',
	'followUp/draft': 'draft_follow_up',
};

export function buildToolCall(resource: string, operation: string, get: ParamGetter): ToolCall {
	const tool = OPERATION_TOOLS[`${resource}/${operation}`];
	if (!tool) throw new Error(`MentionFox has no operation "${operation}" for "${resource}". Open the node and pick one from the list.`);
	const a: IDataObject = {};
	switch (tool) {
		case 'get_snapshot':
		case 'get_full_report':
			a.subject = text(get('subject'));
			a.subject_type = text(get('subject_type', 'company')) || 'company';
			put(a, 'company', text(get('company', '')));
			if (get('new_report', false) === true) a.new_report = true;
			break;
		case 'enrich_person':
			put(a, 'name', text(get('name', '')));
			put(a, 'company', text(get('company', '')));
			put(a, 'person_id', text(get('person_id', '')));
			break;
		case 'get_dossier':
			put(a, 'name', text(get('name', '')));
			put(a, 'company', text(get('company', '')));
			put(a, 'person_id', text(get('person_id', '')));
			a.format = text(get('format', 'summary')) === 'full' ? 'full' : 'summary';
			if (get('refresh', false) === true) a.refresh = true;
			break;
		case 'compare_people':
			a.people = list(get('people', ''));
			put(a, 'context', text(get('context', '')));
			break;
		case 'source_check':
			a.input = text(get('input'));
			put(a, 'name', text(get('name', '')));
			put(a, 'title', text(get('title', '')));
			put(a, 'employer', text(get('employer', '')));
			break;
		case 'find_buyers_now':
			a.url = text(get('url'));
			a.days = num(get('days', 30), 30) === 90 ? 90 : 30;
			a.limit = Math.min(10, Math.max(1, num(get('limit', 10), 10)));
			put(a, 'state', text(get('state', '')).toUpperCase());
			put(a, 'trigger_types', list(get('trigger_types', '')));
			break;
		case 'scan_for_mentions':
			a.topic = text(get('topic'));
			a.hours_back = Math.min(24, Math.max(1, num(get('hours_back', 24), 24)));
			put(a, 'sources', list(get('sources', '')));
			break;
		case 'get_my_recent_research':
			a.limit = Math.min(50, Math.max(1, num(get('limit', 10), 10)));
			break;
		case 'export_report':
			a.report_type = text(get('report_type', 'dossier'));
			a.report_id = text(get('report_id'));
			a.format = text(get('format', 'pdf')) || 'pdf';
			break;
		case 'draft_follow_up':
			a.lead = text(get('lead'));
			break;
	}
	return { tool, args: a };
}

/** The one field each operation cannot work without; the node refuses an empty one before spending anything. */
export const REQUIRED: Record<string, string[]> = {
	get_snapshot: ['subject'], get_full_report: ['subject'], source_check: ['input'], find_buyers_now: ['url'],
	scan_for_mentions: ['topic'], export_report: ['report_id'], draft_follow_up: ['lead'], compare_people: ['people'],
};

export function missingRequired(call: ToolCall): string | null {
	for (const k of REQUIRED[call.tool] || []) {
		const v = call.args[k];
		if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) return k;
	}
	if (call.tool === 'compare_people' && Array.isArray(call.args.people) && (call.args.people as unknown[]).length < 2) return 'people (at least two)';
	if ((call.tool === 'enrich_person' || call.tool === 'get_dossier') && !call.args.name && !call.args.person_id) return 'name';
	return null;
}
