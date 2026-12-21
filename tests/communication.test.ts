/* eslint-disable @n8n/community-nodes/no-restricted-imports --
 * vitest is a dev-only dependency; the community-nodes import allowlist is
 * meant for shipped node code, and this test file is never published.
 */
import { describe, expect, it } from 'vitest';
import { NodeHelpers } from 'n8n-workflow';
import type { ILoadOptionsFunctions, INodeParameters } from 'n8n-workflow';

import {
	buildCommunicationBody,
	CommunicationInputError,
	parseContactIds,
	SMS_MAX_LENGTH,
	readCommunicationInput,
	toPositiveInt,
} from '../nodes/MinistryPlatform/shared/communication';
import { MinistryPlatformTmc } from '../nodes/MinistryPlatform/MinistryPlatformTmc.node';
import type { CommunicationInput } from '../nodes/MinistryPlatform/shared/communication';
import {
	getSmsNumbers,
	isNoTableAccessError,
	SMS_NUMBERS_NO_ACCESS_MESSAGE,
	toSmsNumberResults,
} from '../nodes/MinistryPlatform/listSearch/getSmsNumbers';

/**
 * Shape of the two live "Mandated Reporter" Send nodes (n8n workflow
 * ENb9AVrYgJIdL64R): Email by default, IDs arriving as expression results,
 * empty Additional Options.
 */
const liveEmail: CommunicationInput = {
	communicationType: 'Email',
	authorUserId: '4472',
	fromContactId: 123,
	replyToContactId: '456',
	subject: 'Your certification expires by December 5',
	body: '<p>Please renew.</p>',
	contacts: 789,
	additionalOptions: {},
};

const sms = (overrides: Partial<CommunicationInput> = {}): CommunicationInput => ({
	communicationType: 'SMS',
	authorUserId: 4472,
	fromContactId: 123,
	replyToContactId: 0,
	subject: 'Youth group moved to 7pm tonight',
	body: undefined,
	contacts: '789, 790',
	textPhoneNumberId: '1',
	additionalOptions: {},
	...overrides,
});

describe('buildCommunicationBody — Email', () => {
	it('sends Email values exactly as supplied (same payload as 0.3.0)', () => {
		expect(buildCommunicationBody(liveEmail)).toEqual({
			CommunicationType: 'Email',
			AuthorUserId: '4472',
			FromContactId: 123,
			ReplyToContactId: '456',
			Subject: 'Your certification expires by December 5',
			Body: '<p>Please renew.</p>',
			Contacts: [789],
		});
	});

	it('passes IsBulkEmail and StartDate through when set', () => {
		const body = buildCommunicationBody({
			...liveEmail,
			additionalOptions: { isBulkEmail: false, startDate: '2026-12-01T09:00:00' },
		});
		expect(body.IsBulkEmail).toBe(false);
		expect(body.StartDate).toBe('2026-12-01T09:00:00');
	});

	it('does not send TextPhoneNumberId for Email', () => {
		const body = buildCommunicationBody({
			...liveEmail,
			textPhoneNumberId: 1,
			additionalOptions: { textPhoneNumberId: 1 },
		});
		expect(body).not.toHaveProperty('TextPhoneNumberId');
	});

	it('still requires Reply-To for Email', () => {
		expect(() => buildCommunicationBody({ ...liveEmail, replyToContactId: 0 })).toThrow(
			'Reply-To Contact ID must be a positive whole number',
		);
	});
});

describe('buildCommunicationBody — SMS', () => {
	it('sends TextPhoneNumberId, the text in Subject and Body, and Reply-To = From', () => {
		expect(buildCommunicationBody(sms())).toEqual({
			CommunicationType: 'SMS',
			AuthorUserId: 4472,
			FromContactId: 123,
			ReplyToContactId: 123,
			Subject: 'Youth group moved to 7pm tonight',
			Body: 'Youth group moved to 7pm tonight',
			Contacts: [789, 790],
			TextPhoneNumberId: 1,
		});
	});

	it.each([
		['missing', undefined],
		['0 (the old default)', 0],
		['empty string', ''],
		['not a number', 'abc'],
		['negative', -1],
		['fraction', 1.5],
		['empty resource locator', { mode: 'list', value: '' }],
	])('refuses an SMS whose number is %s', (_label, value) => {
		expect(() => buildCommunicationBody(sms({ textPhoneNumberId: value }))).toThrow(
			CommunicationInputError,
		);
		expect(() => buildCommunicationBody(sms({ textPhoneNumberId: value }))).toThrow(
			/SMS Number is required/,
		);
	});

	it('falls back to the pre-0.4.0 Additional Options location', () => {
		const body = buildCommunicationBody(
			sms({ textPhoneNumberId: '', additionalOptions: { textPhoneNumberId: 2 } }),
		);
		expect(body.TextPhoneNumberId).toBe(2);
	});

	it('prefers the top-level field over the legacy one', () => {
		const body = buildCommunicationBody(
			sms({ textPhoneNumberId: 3, additionalOptions: { textPhoneNumberId: 2 } }),
		);
		expect(body.TextPhoneNumberId).toBe(3);
	});

	it('accepts a resource-locator object', () => {
		const body = buildCommunicationBody(sms({ textPhoneNumberId: { mode: 'id', value: '4' } }));
		expect(body.TextPhoneNumberId).toBe(4);
	});

	it('uses an explicit Reply-To when given', () => {
		expect(buildCommunicationBody(sms({ replyToContactId: '555' })).ReplyToContactId).toBe(555);
	});

	it('never sends IsBulkEmail for SMS', () => {
		const body = buildCommunicationBody(sms({ additionalOptions: { isBulkEmail: true } }));
		expect(body).not.toHaveProperty('IsBulkEmail');
	});

	it('accepts exactly 500 characters and refuses 501', () => {
		expect(() =>
			buildCommunicationBody(sms({ subject: 'a'.repeat(SMS_MAX_LENGTH) })),
		).not.toThrow();
		expect(() => buildCommunicationBody(sms({ subject: 'a'.repeat(SMS_MAX_LENGTH + 1) }))).toThrow(
			'Message Text must be 500 characters or fewer for SMS',
		);
	});

	it('refuses empty message text', () => {
		expect(() => buildCommunicationBody(sms({ subject: '   ' }))).toThrow(
			'Message Text is required for SMS',
		);
	});
});

describe('buildCommunicationBody — shared checks', () => {
	it('refuses a type MP does not accept, without echoing it', () => {
		let message = '';
		try {
			buildCommunicationBody({ ...liveEmail, communicationType: 'Text' });
		} catch (error) {
			message = (error as Error).message;
		}
		expect(message).toBe('Communication Type must be one of: Email, SMS');
		expect(message).not.toContain('Text');
	});

	it.each([
		['authorUserId', 'Author User ID'],
		['fromContactId', 'From Contact ID'],
	] as const)('refuses %s of 0', (field, label) => {
		expect(() => buildCommunicationBody({ ...liveEmail, [field]: 0 })).toThrow(
			`${label} must be a positive whole number`,
		);
	});

	it('sends SendToContactParents only when the option is set', () => {
		expect(buildCommunicationBody(liveEmail)).not.toHaveProperty('SendToContactParents');
		expect(
			buildCommunicationBody({ ...liveEmail, additionalOptions: { sendToContactParents: true } })
				.SendToContactParents,
		).toBe(true);
		expect(
			buildCommunicationBody(sms({ additionalOptions: { sendToContactParents: false } }))
				.SendToContactParents,
		).toBe(false);
	});
});

describe('parseContactIds', () => {
	it('accepts a number, an array and a comma-separated string', () => {
		expect(parseContactIds(5)).toEqual([5]);
		expect(parseContactIds([5, '6'])).toEqual([5, 6]);
		expect(parseContactIds(' 5, 6 ,, 7 ')).toEqual([5, 6, 7]);
	});

	it('refuses an invalid ID and an empty list', () => {
		expect(() => parseContactIds('5, x')).toThrow(
			'Recipient Contact IDs must be positive whole numbers (entry 2 is not)',
		);
		expect(() => parseContactIds('0')).toThrow('(entry 1 is not)');
	});

	it('never echoes the bad value', () => {
		expect(() => parseContactIds('5, someone@example.org')).toThrow(
			expect.objectContaining({ message: expect.not.stringContaining('someone') }),
		);
		expect(() => parseContactIds('')).toThrow('At least one Recipient Contact ID is required');
		expect(() => parseContactIds([])).toThrow('At least one Recipient Contact ID is required');
	});
});

describe('toPositiveInt', () => {
	it.each([
		[1, 1],
		['42', 42],
		[' 7 ', 7],
		[{ mode: 'list', value: '9' }, 9],
		[0, undefined],
		['', undefined],
		[null, undefined],
		[true, undefined],
		['1e2', 100],
		['2.5', undefined],
	])('%j → %j', (input, expected) => {
		expect(toPositiveInt(input)).toBe(expected);
	});
});

describe('toSmsNumberResults', () => {
	const rows = [
		{ SMS_Number_ID: 3, Number_Title: 'Youth', SMS_Number: '+13125550103', Default: false },
		{ SMS_Number_ID: 1, Number_Title: 'Twilio MP Main', SMS_Number: '+13125550101', Default: true },
		{ SMS_Number_ID: 2, Number_Title: 'Adults', SMS_Number: null, Default: false },
	];

	it('lists the default number first, then by title', () => {
		expect(toSmsNumberResults(rows)).toEqual([
			{ name: 'Twilio MP Main (+13125550101) — default', value: '1' },
			{ name: 'Adults', value: '2' },
			{ name: 'Youth (+13125550103)', value: '3' },
		]);
	});

	it('filters by title, phone number, or exact ID', () => {
		expect(toSmsNumberResults(rows, 'youth').map((r) => r.value)).toEqual(['3']);
		expect(toSmsNumberResults(rows, '0101').map((r) => r.value)).toEqual(['1']);
		expect(
			toSmsNumberResults([{ SMS_Number_ID: 7, Number_Title: 'Office' }], '7').map((r) => r.value),
		).toEqual(['7']);
	});
});

/**
 * getSmsNumbers through the real transport, with a fake n8n context. The
 * refused-read case mirrors MP's live answer (seen 2026-12-21, before the
 * API client's user was given the Outbound SMS Numbers page).
 */
describe('getSmsNumbers', () => {
	function contextFor(tableResponse: () => unknown): ILoadOptionsFunctions {
		let n = 0;
		return {
			getCredentials: async () => ({
				baseUrl: `https://sms-numbers-test-${++n}.example.com`,
				clientId: 'test-client',
				clientSecret: 'not-a-secret',
				scope: 'test-scope',
			}),
			getNode: () => ({
				id: 'x',
				name: 'MP',
				type: 'test',
				typeVersion: 1,
				position: [0, 0],
				parameters: {},
			}),
			helpers: {
				httpRequest: async (options: { url: string }) => {
					if (options.url.endsWith('/oauth/connect/token')) {
						return { access_token: 'token', expires_in: 3600 };
					}
					return tableResponse();
				},
			},
		} as unknown as ILoadOptionsFunctions;
	}

	it('returns the active numbers, default first', async () => {
		const ctx = contextFor(() => [
			{ SMS_Number_ID: 2, Number_Title: 'Youth', SMS_Number: '+13125550102', Default: false },
			{ SMS_Number_ID: 1, Number_Title: 'Main', SMS_Number: '+13125550101', Default: true },
		]);
		const { results } = await getSmsNumbers.call(ctx);
		expect(results.map((r) => r.value)).toEqual(['1', '2']);
	});

	it('explains a refused read and points to By ID', async () => {
		const ctx = contextFor(() => {
			throw Object.assign(new Error('Request failed with status code 500'), {
				response: {
					status: 500,
					data: {
						Message:
							"User 'PowerAutomate' does not have access to the table or table does not exist.",
					},
				},
			});
		});
		await expect(getSmsNumbers.call(ctx)).rejects.toThrow(SMS_NUMBERS_NO_ACCESS_MESSAGE);
	});

	it('passes other errors through', async () => {
		const ctx = contextFor(() => {
			throw Object.assign(new Error('Request failed with status code 500'), {
				response: { status: 500, data: { Message: 'Invalid column name' } },
			});
		});
		await expect(getSmsNumbers.call(ctx)).rejects.toThrow(/Invalid column name/);
	});
});

describe('isNoTableAccessError', () => {
	it.each([
		[{ message: "User 'X' does not have access to the table or table does not exist." }, true],
		[{ message: 'HTTP 500', description: 'User does not have access to the table' }, true],
		[{ message: 'Invalid column name' }, false],
		[null, false],
		['does not have access to the table', false],
	])('%j → %j', (error, expected) => {
		expect(isNoTableAccessError(error)).toBe(expected);
	});
});

/**
 * End-to-end through n8n's own parameter handling: saved node parameters are
 * normalized by NodeHelpers.getNodeParameters against the real node description
 * (what the Workflow constructor does before execute()), read with
 * readCommunicationInput, then built. Catches description changes that silently
 * drop saved values.
 */
describe('saved node parameters → payload', () => {
	const description = new MinistryPlatformTmc().description;

	/** Normalize like n8n, then resolve the simple `=value` expressions these fixtures use. */
	function payloadFor(saved: INodeParameters) {
		const params = NodeHelpers.getNodeParameters(
			description.properties,
			saved,
			true,
			false,
			{ typeVersion: 1 },
			description,
		) as INodeParameters;
		const resolve = (value: unknown): unknown =>
			typeof value === 'string' && value.startsWith('=') && !value.includes('{{')
				? value.slice(1)
				: value;
		return buildCommunicationBody(
			readCommunicationInput((name, fallback, options) => {
				let value: unknown = params[name] ?? fallback;
				if (
					options?.extractValue &&
					value !== null &&
					typeof value === 'object' &&
					'value' in (value as object)
				) {
					value = (value as { value: unknown }).value;
				}
				return resolve(value);
			}),
		);
	}

	it('the live Mandated Reporter Email node sends the same payload as 0.3.0', () => {
		// Shape of "Send Expiring Soon Email" (workflow ENb9AVrYgJIdL64R), with the
		// template expressions replaced by their resolved values. communicationType
		// is not saved: it falls back to the Email default.
		expect(
			payloadFor({
				resource: 'communication',
				body: '<p>Please renew.</p>',
				subject: 'Renew by December 5',
				contacts: '789',
				authorUserId: '=4472',
				fromContactId: 181412,
				replyToContactId: 181412,
				additionalOptions: {},
			}),
		).toEqual({
			CommunicationType: 'Email',
			AuthorUserId: '4472',
			FromContactId: 181412,
			ReplyToContactId: 181412,
			Subject: 'Renew by December 5',
			Body: '<p>Please renew.</p>',
			Contacts: [789],
		});
	});

	it('a pre-0.4.0 SMS node keeps its Additional Options number', () => {
		expect(
			payloadFor({
				resource: 'communication',
				communicationType: 'SMS',
				authorUserId: 4472,
				fromContactId: 123,
				replyToContactId: 123,
				subject: 'Hello',
				body: 'Hello',
				contacts: '789',
				additionalOptions: { textPhoneNumberId: 7 },
			}).TextPhoneNumberId,
		).toBe(7);
	});

	it('a new SMS node sends the picked SMS Number', () => {
		const body = payloadFor({
			resource: 'communication',
			communicationType: 'SMS',
			textPhoneNumberId: { __rl: true, mode: 'list', value: '1' },
			authorUserId: 4472,
			fromContactId: 123,
			subject: 'Hello',
			contacts: '789',
		});
		expect(body).toMatchObject({
			TextPhoneNumberId: 1,
			Subject: 'Hello',
			Body: 'Hello',
			ReplyToContactId: 123,
		});
	});

	it('an SMS node with no number is refused before any request', () => {
		expect(() =>
			payloadFor({
				resource: 'communication',
				communicationType: 'SMS',
				authorUserId: 4472,
				fromContactId: 123,
				subject: 'Hello',
				contacts: '789',
			}),
		).toThrow(/SMS Number is required/);
	});

	it('an SMS node has no required-parameter issue that would block a pre-0.4.0 node', () => {
		const saved: INodeParameters = {
			resource: 'communication',
			communicationType: 'SMS',
			authorUserId: 4472,
			fromContactId: 123,
			subject: 'Hello',
			contacts: '789',
			additionalOptions: { textPhoneNumberId: 7 },
		};
		const params = NodeHelpers.getNodeParameters(
			description.properties,
			saved,
			true,
			false,
			{ typeVersion: 1 },
			description,
		) as INodeParameters;
		const issues = NodeHelpers.getNodeParametersIssues(description.properties, {
			id: 'x',
			name: 'Send',
			type: 'ministryPlatformTmc',
			typeVersion: 1,
			position: [0, 0],
			parameters: params,
		});
		expect(issues?.parameters?.textPhoneNumberId).toBeUndefined();
	});
});
