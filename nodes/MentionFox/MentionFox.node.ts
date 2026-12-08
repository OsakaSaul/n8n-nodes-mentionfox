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

const prop = (p: INodeProperties): INodeProperties => p;

const properties: INodeProperties[] = [
	prop({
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
	}),

	// ── Snapshot or Report
	prop({
		displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'snapshot', displayOptions: show('subject'),
		options: [
			{ name: 'Snapshot', value: 'snapshot', action: 'Get a short brief on a subject', description: 'A short brief: red flags with sources, who runs it, who funded it' },
			{ name: 'Order Full Report', value: 'fullReport', action: 'Order a full written report', description: 'The long version, section by section, ending with its sources. Needs a plan that includes it.' },
		],
	}),
	prop({ displayName: 'Subject', name: 'subject', type: 'string', required: true, default: '', placeholder: 'Acme Corp, or Jane Doe', displayOptions: show('subject'), description: 'The company, person or publication to look up' }),
	prop({
		displayName: 'Subject Type', name: 'subject_type', type: 'options', default: 'company', displayOptions: show('subject'),
		options: SUBJECT_TYPES.map((t) => ({ name: t.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), value: t })),
		description: 'What kind of subject this is. It decides which checks are run.',
	}),
	prop({ displayName: 'Company', name: 'company', type: 'string', default: '', displayOptions: show('subject'), description: 'The employer, when the subject is a person with a common name' }),
	prop({ displayName: 'Make a New Report', name: 'new_report', type: 'boolean', default: false, displayOptions: show('subject'), description: 'Whether to make a fresh one instead of returning the latest one already made' }),

	// ── Person
	prop({
		displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'enrich', displayOptions: show('person'),
		options: [
			{ name: 'Compare People', value: 'compare', action: 'Compare two to five people', description: 'Two to five people side by side' },
			{ name: 'Dossier', value: 'dossier', action: 'Get everything on file about a person' },
			{ name: 'Enrich Person', value: 'enrich', action: 'Find how to reach a person', description: 'Email, phone where there is one, profile links and current role' },
			{ name: 'Source Check', value: 'sourceCheck', action: 'Check someone is who they say they are', description: 'Checks the claims in a pitch, a name or a link against the official lists that record them' },
		],
	}),
	prop({ displayName: 'Name', name: 'name', type: 'string', default: '', displayOptions: show('person', ['enrich', 'dossier', 'sourceCheck']), description: 'The person\'s name' }),
	prop({ displayName: 'Company', name: 'company', type: 'string', default: '', displayOptions: show('person', ['enrich', 'dossier']), description: 'Their employer. Add it when the name is a common one.' }),
	prop({ displayName: 'Person ID', name: 'person_id', type: 'string', default: '', displayOptions: show('person', ['enrich', 'dossier']), description: 'An ID from an earlier result, instead of a name' }),
	prop({
		displayName: 'Format', name: 'format', type: 'options', default: 'summary', displayOptions: show('person', 'dossier'),
		options: [{ name: 'Summary', value: 'summary' }, { name: 'Full', value: 'full' }],
	}),
	prop({ displayName: 'Refresh', name: 'refresh', type: 'boolean', default: false, displayOptions: show('person', 'dossier'), description: 'Whether to rebuild the dossier instead of returning the one on file' }),
	prop({ displayName: 'People', name: 'people', type: 'string', typeOptions: { rows: 3 }, default: '', placeholder: 'Jane Doe, John Roe', displayOptions: show('person', 'compare'), description: 'Two to five names, separated by commas or new lines' }),
	prop({ displayName: 'What to Compare Them For', name: 'context', type: 'string', default: '', displayOptions: show('person', 'compare'), description: 'Optional: the decision the comparison is for' }),
	prop({ displayName: 'Pitch, Name or Link', name: 'input', type: 'string', typeOptions: { rows: 4 }, required: true, default: '', displayOptions: show('person', 'sourceCheck'), description: 'Paste whatever you have: the pitch email, a name, a link. The claims are read out of it.' }),
	prop({ displayName: 'Title Claimed', name: 'title', type: 'string', default: '', displayOptions: show('person', 'sourceCheck'), description: 'Optional: the title they claim' }),
	prop({ displayName: 'Employer Claimed', name: 'employer', type: 'string', default: '', displayOptions: show('person', 'sourceCheck'), description: 'Optional: the employer they claim' }),

	// ── Buyers
	prop({ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'find', displayOptions: show('buyers'), options: [{ name: 'Find Buyers Now', value: 'find', action: 'Find companies with a reason to buy now', description: 'Up to 10 companies with a recent filed event that gives them a reason to buy from you' }] }),
	prop({ displayName: 'Your Website', name: 'url', type: 'string', required: true, default: '', placeholder: 'https://example.com', displayOptions: show('buyers'), description: 'The site of the business you sell for. It is read to learn what you sell.' }),
	prop({ displayName: 'Look Back', name: 'days', type: 'options', default: 30, displayOptions: show('buyers'), options: [{ name: '30 Days', value: 30 }, { name: '90 Days', value: 90 }] }),
	prop({ displayName: 'Limit', name: 'limit', type: 'number', typeOptions: { minValue: 1 }, default: 50, displayOptions: show('buyers'), description: 'Max number of results to return' }),
	prop({ displayName: 'State', name: 'state', type: 'string', default: '', placeholder: 'CA', displayOptions: show('buyers'), description: 'Optional two-letter US state to limit the search to' }),
	prop({ displayName: 'Trigger Types', name: 'trigger_types', type: 'string', default: '', displayOptions: show('buyers'), description: 'Optional: only these kinds of event, separated by commas' }),

	// ── Mentions
	prop({ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'scan', displayOptions: show('mentions'), options: [{ name: 'Scan', value: 'scan', action: 'Scan for mentions', description: 'Posts, comments, articles and videos that mention a topic, with a link and a sentiment for each' }] }),
	prop({ displayName: 'Topic', name: 'topic', type: 'string', required: true, default: '', placeholder: 'Your brand, product or competitor', displayOptions: show('mentions') }),
	prop({ displayName: 'Hours Back', name: 'hours_back', type: 'number', typeOptions: { minValue: 1, maxValue: 24 }, default: 24, displayOptions: show('mentions') }),
	prop({ displayName: 'Platforms', name: 'sources', type: 'string', default: '', displayOptions: show('mentions'), description: 'Optional: only these platforms, separated by commas. Each platform looked at uses credits, so a Schedule Trigger once a day is the usual way to run this.' }),

	// ── Research
	prop({
		displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'recent', displayOptions: show('research'),
		options: [
			{ name: 'Export Report', value: 'export', action: 'Make a sendable file from a report', description: 'A web page, a print-ready page or plain text, with your own name and colours if you set them in MentionFox' },
			{ name: 'Recent Research', value: 'recent', action: 'List what you already looked up', description: 'Your own history: people researched, write-ups made, calls run. Free.' },
		],
	}),
	prop({ displayName: 'Limit', name: 'limit', type: 'number', typeOptions: { minValue: 1 }, default: 50, displayOptions: show('research', 'recent'), description: 'Max number of results to return' }),
	prop({ displayName: 'Report Type', name: 'report_type', type: 'options', default: 'dossier', displayOptions: show('research', 'export'), options: REPORT_TYPES.map((t) => ({ name: t.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), value: t })) }),
	prop({ displayName: 'Report ID', name: 'report_id', type: 'string', required: true, default: '', displayOptions: show('research', 'export'), description: 'The ID of a report you already have' }),
	prop({ displayName: 'File Format', name: 'format', type: 'options', default: 'pdf', displayOptions: show('research', 'export'), options: [{ name: 'HTML', value: 'html' }, { name: 'PDF (Print-Ready Page)', value: 'pdf' }, { name: 'Markdown', value: 'markdown' }] }),

	// ── Follow-up
	prop({ displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'draft', displayOptions: show('followUp'), options: [{ name: 'Draft Follow-Up', value: 'draft', action: 'Draft a follow up from your lead history', description: 'Three drafts with different angles, each with one line saying what it is based on. Nothing is sent.' }] }),
	prop({ displayName: 'Lead', name: 'lead', type: 'string', required: true, default: '', placeholder: 'name@company.com', displayOptions: show('followUp'), description: 'One of your own CRM leads: an email address, a profile address or a CRM contact ID' }),
];

export class MentionFox implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'MentionFox',
		name: 'mentionFox',
		icon: 'file:icons/mentionfox.svg',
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
				const call = buildToolCall(resource, operation, (name, fallback) => this.getNodeParameter(name, i, fallback));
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
