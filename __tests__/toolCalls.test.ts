import { buildToolCall, missingRequired, OPERATION_TOOLS, SUBJECT_TYPES } from '../nodes/MentionFox/toolCalls';

// The eleven tools the MentionFox MCP server listed on 2026-12-03 (tools/list). The node must offer exactly these and no placeholder.
const LIVE_TOOLS = [
	'source_check', 'enrich_person', 'get_snapshot', 'get_full_report', 'get_dossier', 'compare_people',
	'scan_for_mentions', 'export_report', 'get_my_recent_research', 'find_buyers_now', 'draft_follow_up',
];

const getter = (p: Record<string, unknown>) => (name: string, fallback?: unknown) => (name in p ? p[name] : fallback);

describe('operation table', () => {
	it('maps every operation to a live tool and every live tool to one operation', () => {
		const tools = Object.values(OPERATION_TOOLS).sort();
		expect(tools).toEqual([...LIVE_TOOLS].sort());
	});
	it('refuses a pair that does not exist instead of sending something else', () => {
		expect(() => buildToolCall('geoFixer', 'run_audit', getter({}))).toThrow(/no operation/);
		expect(() => buildToolCall('mentions', 'score_intent', getter({}))).toThrow(/no operation/);
	});
	it('offers the subject types the server describes', () => {
		expect(SUBJECT_TYPES).toContain('company');
		expect(SUBJECT_TYPES).toContain('physician');
		expect(new Set(SUBJECT_TYPES).size).toBe(SUBJECT_TYPES.length);
	});
});

describe('arguments sent', () => {
	it('snapshot and full report send subject and subject_type', () => {
		const c = buildToolCall('subject', 'snapshot', getter({ subject: ' Acme Corp ', subject_type: 'company', new_report: true }));
		expect(c).toEqual({ tool: 'get_snapshot', args: { subject: 'Acme Corp', subject_type: 'company', new_report: true } });
		expect(buildToolCall('subject', 'fullReport', getter({ subject: 'Jane Doe', subject_type: 'founder', company: 'Acme' })).args).toEqual({ subject: 'Jane Doe', subject_type: 'founder', company: 'Acme' });
	});
	it('enrich and dossier leave out empty fields', () => {
		expect(buildToolCall('person', 'enrich', getter({ name: 'Jane Doe', company: '', person_id: '' })).args).toEqual({ name: 'Jane Doe' });
		expect(buildToolCall('person', 'dossier', getter({ name: 'Jane Doe', format: 'full', refresh: true })).args).toEqual({ name: 'Jane Doe', format: 'full', refresh: true });
	});
	it('compare splits names on commas and new lines', () => {
		expect(buildToolCall('person', 'compare', getter({ people: 'Jane Doe, John Roe\nAda Lee', context: 'hiring' })).args).toEqual({ people: ['Jane Doe', 'John Roe', 'Ada Lee'], context: 'hiring' });
	});
	it('source check sends the pasted input and the optional claims', () => {
		expect(buildToolCall('person', 'sourceCheck', getter({ input: 'Dr Jane Doe, cardiologist', title: 'Cardiologist' })).args).toEqual({ input: 'Dr Jane Doe, cardiologist', title: 'Cardiologist' });
	});
	it('buyers clamps days to 30 or 90 and limit to 1..10', () => {
		expect(buildToolCall('buyers', 'find', getter({ url: 'https://example.com', days: 45, limit: 99, state: 'ca' })).args).toEqual({ url: 'https://example.com', days: 30, limit: 10, state: 'CA' });
		expect(buildToolCall('buyers', 'find', getter({ url: 'https://example.com', days: 90, limit: 0 })).args).toMatchObject({ days: 90, limit: 1 });
	});
	it('scan clamps hours_back and splits platforms', () => {
		expect(buildToolCall('mentions', 'scan', getter({ topic: 'MentionFox', hours_back: 9999, sources: 'reddit, hackernews' })).args).toEqual({ topic: 'MentionFox', hours_back: 24, sources: ['reddit', 'hackernews'] });
	});
	it('recent research, export and follow-up', () => {
		expect(buildToolCall('research', 'recent', getter({ limit: 5 })).args).toEqual({ limit: 5 });
		expect(buildToolCall('research', 'export', getter({ report_type: 'dossier', report_id: 'abc', format: 'pdf' })).args).toEqual({ report_type: 'dossier', report_id: 'abc', format: 'pdf' });
		expect(buildToolCall('followUp', 'draft', getter({ lead: 'a@b.co' })).args).toEqual({ lead: 'a@b.co' });
	});
});

describe('nothing is spent on an empty request', () => {
	it('flags the missing field', () => {
		expect(missingRequired(buildToolCall('subject', 'snapshot', getter({ subject: '' })))).toBe('subject');
		expect(missingRequired(buildToolCall('mentions', 'scan', getter({ topic: '' })))).toBe('topic');
		expect(missingRequired(buildToolCall('person', 'sourceCheck', getter({ input: '' })))).toBe('input');
		expect(missingRequired(buildToolCall('person', 'enrich', getter({})))).toBe('name');
		expect(missingRequired(buildToolCall('person', 'compare', getter({ people: 'Only One' })))).toMatch(/at least two/);
	});
	it('passes a complete request', () => {
		expect(missingRequired(buildToolCall('person', 'enrich', getter({ name: 'Jane Doe' })))).toBeNull();
		expect(missingRequired(buildToolCall('research', 'recent', getter({})))).toBeNull();
	});
});
