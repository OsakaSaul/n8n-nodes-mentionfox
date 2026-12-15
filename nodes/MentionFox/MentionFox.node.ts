import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	IDataObject,
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
} from 'n8n-workflow';
import type { JsonObject } from 'n8n-workflow';

import { mentionFoxApiRequest } from './GenericFunctions';
import { buildToolCall, missingRequired, REPORT_TYPES, SUBJECT_TYPES } from './toolCalls';

/**
 * MentionFox node: one operation for each of the eleven MentionFox operations, nothing else.
 * Each is one call to the MentionFox REST API (https://mentionfox.com/api/v1/<operation>); there are no placeholders.
 * Each call uses credits from the account the key belongs to (see the pricing page).
 */

const show = (resource: string, operation?: string | string[]) => ({
	show: operation ? { resource: [resource], operation: Array.isArray(operation) ? operation : [operation] } : { resource: [resource] },
});

const SUBJECT_TYPE_OPTIONS = SUBJECT_TYPES.map((t) => ({ name: t.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), value: t }));
const REPORT_TYPE_OPTIONS = REPORT_TYPES.map((t) => ({ name: t.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), value: t }));

const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		default: 'subject',
		options: [
			{ name: 'Buyer', value: 'buyers', description: 'Companies with a filed reason to buy from you' },
			{ name: 'Follow-Up', value: 'followUp', description: 'Drafts from your own lead history' },
			{ name: 'Mention', value: 'mentions', description: 'What people said about a brand, product or topic' },
			{ name: 'Person', value: 'person', description: 'Contact details, dossiers, comparisons and Source Check' },
			{ name: 'Research', value: 'research', description: 'Your history and sendable files' },
			{ name: 'Snapshot or Report', value: 'subject', description: 'A short brief or a full written report on a company, person or publication' },
		],
	},

	// ── Snapshot or Report
	{
		displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'snapshot', displayOptions: show('subject'),
		options: [
			{ name: 'Snapshot', value: 'snapshot', action: 'Get a short brief on a subject', description: 'A short brief: red flags with sources, who runs it, who funded it' },
			{ name: 'Order Full Report', value: 'fullReport', action: 'Order a full written report', description: 'The long version, section by section, ending with its sources. Needs a plan that includes it.' },
		],
	},
	{ displayName: 'Subject', name: 'subject', type: 'string', required: true, default: '', placeholder: 'Acme Corp, or Jane Doe', displayOptions: show('subject'), description: 'The company, person or publication to look up' },
	{
		displayName: 'Subject Type', name: 'subject_type', type: 'options', required: true, default: 'company', displayOptions: show('subject'),
		options: SUBJECT_TYPE_OPTIONS,
		description: 'What kind of subject this is. It decides which checks are run.',
	},
	{
		displayName: 'Additional Fields', name: 'subjectFields', type: 'collection', placeholder: 'Add Field', default: {}, displayOptions: show('subject'),
		options: [
			{ displayName: 'Company', name: 'company', type: 'string', default: '', description: 'The employer, when the subject is a person with a common name' },
			{ displayName: 'Make a New Report', name: 'new_report', type: 'boolean', default: false, description: 'Whether to make a fresh one instead of returning the latest one already made' },
		],
	},

	// ── Person
	{
		displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'enrich', displayOptions: show('person'),
		options: [
			{ name: 'Compare People', value: 'compare', action: 'Compare two to five people', description: 'Two to five people side by side' },
			{ name: 'Dossier', value: 'dossier', action: 'Get everything on file about a person', description: 'Everything on file about one person, with sources' },
			{ name: 'Enrich Person', value: 'enrich', action: 'Find how to reach a person', description: 'Email, phone where there is one, profile links and current role' },
			{ name: 'Source Check', value: 'sourceCheck', action: 'Check someone is who they say they are', description: 'Checks the claims in a pitch, a name or a link against the official lists that record them' },
		],
	},
	{
		displayName: 'Identify By', name: 'identifyBy', type: 'options', required: true, default: 'name', displayOptions: show('person', ['enrich', 'dossier']),
		options: [
			{ name: 'Name', value: 'name', description: 'The person\'s name, with their employer in Additional Fields when the name is a common one' },
			{ name: 'Person ID', value: 'personId', description: 'An ID from an earlier MentionFox result' },
		],
		description: 'How to say which person you mean',
	},
	{ displayName: 'Name', name: 'name', type: 'string', required: true, default: '', placeholder: 'Jane Doe', displayOptions: { show: { resource: ['person'], operation: ['enrich', 'dossier'], identifyBy: ['name'] } }, description: 'The person\'s name' },
	{ displayName: 'Person ID', name: 'person_id', type: 'string', required: true, default: '', displayOptions: { show: { resource: ['person'], operation: ['enrich', 'dossier'], identifyBy: ['personId'] } }, description: 'An ID from an earlier MentionFox result' },
	{
		displayName: 'Additional Fields', name: 'personFields', type: 'collection', placeholder: 'Add Field', default: {}, displayOptions: show('person', 'enrich'),
		options: [
			{ displayName: 'Company', name: 'company', type: 'string', default: '', description: 'Their employer. Add it when the name is a common one.' },
		],
	},
	{
		displayName: 'Options', name: 'dossierOptions', type: 'collection', placeholder: 'Add Option', default: {}, displayOptions: show('person', 'dossier'),
		options: [
			{ displayName: 'Company', name: 'company', type: 'string', default: '', description: 'Their employer. Add it when the name is a common one.' },
			{
				displayName: 'Format', name: 'format', type: 'options', default: 'summary', description: 'How much of the dossier to return',
				options: [{ name: 'Summary', value: 'summary' }, { name: 'Full', value: 'full' }],
			},
			{ displayName: 'Refresh', name: 'refresh', type: 'boolean', default: false, description: 'Whether to rebuild the dossier instead of returning the one on file' },
		],
	},
	{ displayName: 'People', name: 'people', type: 'string', typeOptions: { rows: 3 }, required: true, default: '', placeholder: 'Jane Doe, John Roe', displayOptions: show('person', 'compare'), description: 'Two to five names, separated by commas or new lines' },
	{
		displayName: 'Additional Fields', name: 'compareFields', type: 'collection', placeholder: 'Add Field', default: {}, displayOptions: show('person', 'compare'),
		options: [
			{ displayName: 'What to Compare Them For', name: 'context', type: 'string', default: '', description: 'The decision the comparison is for' },
		],
	},
	{ displayName: 'Pitch, Name or Link', name: 'input', type: 'string', typeOptions: { rows: 4 }, required: true, default: '', displayOptions: show('person', 'sourceCheck'), description: 'Paste whatever you have: the pitch email, a name, a link. The claims are read out of it.' },
	{
		displayName: 'Additional Fields', name: 'sourceCheckFields', type: 'collection', placeholder: 'Add Field', default: {}, displayOptions: show('person', 'sourceCheck'),
		options: [
			{ displayName: 'Employer Claimed', name: 'employer', type: 'string', default: '', description: 'The employer they claim' },
			{ displayName: 'Name', name: 'name', type: 'string', default: '', description: 'The person\'s name, when the pitch does not say it' },
			{ displayName: 'Title Claimed', name: 'title', type: 'string', default: '', description: 'The title they claim' },
		],
	},

	// ── Buyers
	{ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'find', displayOptions: show('buyers'), options: [{ name: 'Find Buyers Now', value: 'find', action: 'Find companies with a reason to buy now', description: 'Up to 10 companies with a recent filed event that gives them a reason to buy from you' }] },
	{ displayName: 'Your Website', name: 'url', type: 'string', required: true, default: '', placeholder: 'https://example.com', displayOptions: show('buyers'), description: 'The site of the business you sell for. It is read to learn what you sell.' },
	{ displayName: 'Look Back', name: 'days', type: 'options', required: true, default: 30, displayOptions: show('buyers'), options: [{ name: '30 Days', value: 30 }, { name: '90 Days', value: 90 }], description: 'How far back to look for filed events' },
	{ displayName: 'Limit', name: 'limit', type: 'number', typeOptions: { minValue: 1 }, default: 50, displayOptions: show('buyers'), description: 'Max number of results to return', hint: 'MentionFox returns at most 10 per run.' },
	{
		displayName: 'Additional Filters', name: 'buyerFilters', type: 'collection', placeholder: 'Add Filter', default: {}, displayOptions: show('buyers'),
		options: [
			{ displayName: 'State', name: 'state', type: 'string', default: '', placeholder: 'CA', description: 'A two-letter US state to limit the search to' },
			{ displayName: 'Trigger Types', name: 'trigger_types', type: 'string', default: '', description: 'Only these kinds of event, separated by commas' },
		],
	},

	// ── Mentions
	{ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'scan', displayOptions: show('mentions'), options: [{ name: 'Scan', value: 'scan', action: 'Scan for mentions', description: 'Posts, comments, articles and videos that mention a topic, with a link and a sentiment for each' }] },
	{ displayName: 'Topic', name: 'topic', type: 'string', required: true, default: '', placeholder: 'Your brand, product or competitor', displayOptions: show('mentions'), description: 'The brand, product or topic to look for' },
	{ displayName: 'Hours Back', name: 'hours_back', type: 'number', required: true, typeOptions: { minValue: 1, maxValue: 24 }, default: 24, displayOptions: show('mentions'), description: 'How many hours back to look, up to 24' },
	{
		displayName: 'Options', name: 'mentionOptions', type: 'collection', placeholder: 'Add Option', default: {}, displayOptions: show('mentions'),
		options: [
			{ displayName: 'Platforms', name: 'sources', type: 'string', default: '', description: 'Only these platforms, separated by commas. Each platform looked at uses credits, so a Schedule Trigger once a day is the usual way to run this.' },
		],
	},

	// ── Research
	{
		displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'recent', displayOptions: show('research'),
		options: [
			{ name: 'Export Report', value: 'export', action: 'Make a sendable file from a report', description: 'A web page, a print-ready page or plain text, with your own name and colours if you set them in MentionFox' },
			{ name: 'Recent Research', value: 'recent', action: 'List what you already looked up', description: 'Your own history: people researched, write-ups made, calls run. Free.' },
		],
	},
	{ displayName: 'Limit', name: 'limit', type: 'number', typeOptions: { minValue: 1 }, default: 50, displayOptions: show('research', 'recent'), description: 'Max number of results to return', hint: 'MentionFox returns at most 50.' },
	{ displayName: 'Report Type', name: 'report_type', type: 'options', required: true, default: 'dossier', displayOptions: show('research', 'export'), options: REPORT_TYPE_OPTIONS, description: 'The kind of report the ID belongs to' },
	{ displayName: 'Report ID', name: 'report_id', type: 'string', required: true, default: '', displayOptions: show('research', 'export'), description: 'The ID of a report you already have' },
	{ displayName: 'File Format', name: 'format', type: 'options', required: true, default: 'pdf', displayOptions: show('research', 'export'), options: [{ name: 'HTML', value: 'html' }, { name: 'PDF (Print-Ready Page)', value: 'pdf' }, { name: 'Markdown', value: 'markdown' }], description: 'The kind of file to make' },

	// ── Follow-up
	{ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'draft', displayOptions: show('followUp'), options: [{ name: 'Draft Follow-Up', value: 'draft', action: 'Draft a follow up from your lead history', description: 'Three drafts with different angles, each with one line saying what it is based on. Nothing is sent.' }] },
	{ displayName: 'Lead', name: 'lead', type: 'string', required: true, default: '', placeholder: 'name@company.com', displayOptions: show('followUp'), description: 'One of your own CRM leads: an email address, a profile address or a CRM contact ID' },
];

/**
 * 0.3.3: optional fields sit in a collection per operation (n8n's review rule). A workflow saved with 0.3.2 or earlier
 * kept them at the top level under the same names, so a name not found in the collection is read from there.
 */
const COLLECTIONS: Record<string, string[]> = {
	'subject/snapshot': ['subjectFields'],
	'subject/fullReport': ['subjectFields'],
	'person/enrich': ['personFields'],
	'person/dossier': ['dossierOptions'],
	'person/compare': ['compareFields'],
	'person/sourceCheck': ['sourceCheckFields'],
	'buyers/find': ['buyerFilters'],
	'mentions/scan': ['mentionOptions'],
};

export class MentionFox implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'MentionFox',
		name: 'mentionFox',
		icon: { light: 'file:icons/mentionfox.svg', dark: 'file:icons/mentionfox.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["resource"] + ": " + $parameter["operation"]}}',
		description: 'Check who you are dealing with: Snapshots, Source Check, dossiers, contact details, buyers to call now and mentions',
		defaults: { name: 'MentionFox' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'mentionFoxApi', required: true }],
		properties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const extra: IDataObject = {};
				for (const c of COLLECTIONS[`${resource}/${operation}`] || []) Object.assign(extra, this.getNodeParameter(c, i, {}) as IDataObject);
				const call = buildToolCall(resource, operation, (name, fallback) =>
					name in extra ? extra[name] : this.getNodeParameter(name, i, fallback),
				);
				const missing = missingRequired(call);
				if (missing) throw new NodeOperationError(this.getNode(), `"${missing}" is empty. Nothing was sent.`, { itemIndex: i });
				const data = await mentionFoxApiRequest.call(this, call.tool, call.args);
				out.push({ json: data as IDataObject, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// Both constructors hand back an error that is already of their own kind unchanged.
				throw error instanceof NodeApiError
					? new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i })
					: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}
