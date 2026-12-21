import type { IDataObject } from 'n8n-workflow';

/**
 * Communication types this node sends. They are members of MP's
 * `Platform.Messaging.CommunicationType` enum (Unknown | Email | SMS | RssFeed |
 * GlobalMFA); the node deliberately offers only the two that make sense for
 * `POST /communications`. MP answers anything else (e.g. 'Text') with an opaque 500.
 */
export const COMMUNICATION_TYPES = ['Email', 'SMS'] as const;
export type CommunicationType = (typeof COMMUNICATION_TYPES)[number];

/** `dp_Communications.Subject` is nvarchar(500), and MP sends the Subject as the SMS text. */
export const SMS_MAX_LENGTH = 500;

/**
 * Thrown for input MP would refuse. Messages are fixed text that never echoes
 * the caller's value; the node wraps them in a NodeOperationError with itemIndex.
 */
export class CommunicationInputError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'CommunicationInputError';
	}
}

export interface CommunicationInput {
	communicationType: unknown;
	authorUserId: unknown;
	fromContactId: unknown;
	replyToContactId: unknown;
	/** Email subject line, or the SMS message text. */
	subject: unknown;
	/** Email body. Ignored for SMS (the SMS text is sent in both fields). */
	body: unknown;
	contacts: unknown;
	/** Top-level SMS Number field (resource locator value or plain ID). */
	textPhoneNumberId?: unknown;
	additionalOptions?: IDataObject;
}

/**
 * Unwrap a resource-locator value (`{ mode, value }`) to its value.
 */
function unwrapLocator(value: unknown): unknown {
	if (value !== null && typeof value === 'object' && !Array.isArray(value) && 'value' in value) {
		return (value as { value: unknown }).value;
	}
	return value;
}

/**
 * Coerce to a positive integer, or return undefined. Accepts numbers and numeric
 * strings, because workflow expressions (e.g. `={{ $json.From_Contact }}`) often
 * resolve to strings. 0, '', NaN, negatives and fractions are all "absent".
 */
export function toPositiveInt(value: unknown): number | undefined {
	const raw = unwrapLocator(value);
	if (raw === null || raw === undefined) return undefined;
	if (typeof raw !== 'number' && typeof raw !== 'string') return undefined;
	if (typeof raw === 'string' && raw.trim() === '') return undefined;
	const n = Number(raw);
	return Number.isInteger(n) && n > 0 ? n : undefined;
}

function requirePositiveInt(value: unknown, label: string): number {
	const n = toPositiveInt(value);
	if (n === undefined) {
		throw new CommunicationInputError(`${label} must be a positive whole number`);
	}
	return n;
}

/**
 * Parse recipients: a number (single ID via expression), an array of IDs, or a
 * comma-separated string typed by hand.
 */
export function parseContactIds(contactsRaw: unknown): number[] {
	const rawTokens: unknown[] = Array.isArray(contactsRaw)
		? contactsRaw
		: typeof contactsRaw === 'string'
			? contactsRaw.split(',')
			: [contactsRaw];

	const contacts = rawTokens
		.map((token) => (token === null || token === undefined ? '' : String(token).trim()))
		.filter((token) => token.length > 0)
		.map((token, index) => {
			const parsed = parseInt(token, 10);
			if (isNaN(parsed) || parsed < 1) {
				// Report the position, not the value: a mis-mapped expression could
				// put an email address or name here.
				throw new CommunicationInputError(
					`Recipient Contact IDs must be positive whole numbers (entry ${index + 1} is not)`,
				);
			}
			return parsed;
		});

	if (contacts.length === 0) {
		throw new CommunicationInputError('At least one Recipient Contact ID is required');
	}
	return contacts;
}

function isCommunicationType(value: unknown): value is CommunicationType {
	return (COMMUNICATION_TYPES as readonly unknown[]).includes(value);
}

/**
 * Build the `POST /communications` body, refusing input MP would answer with a 500.
 *
 * SMS rules (MP behaviour, confirmed live in mp-senior-care #103 / tmc-app):
 * - `TextPhoneNumberId` (dp_SMS_Numbers.SMS_Number_ID) is required. The Swagger
 *   only says so in its description, not in the schema's `required` list, and MP
 *   answers a missing one with an opaque 500. Read from the top-level field,
 *   falling back to the pre-0.4.0 Additional Options location.
 * - MP delivers the Subject as the text, so the text goes in Subject and Body.
 * - Reply-To defaults to From; IsBulkEmail is an email concept and is not sent.
 *
 * Email values are validated but sent exactly as supplied (e.g. an expression
 * resolving to the string "4472" stays a string), so Email payloads are
 * byte-for-byte what 0.3.0 sent.
 */
export function buildCommunicationBody(input: CommunicationInput): IDataObject {
	const additionalOptions = input.additionalOptions ?? {};
	const communicationType = input.communicationType;
	if (!isCommunicationType(communicationType)) {
		throw new CommunicationInputError(
			`Communication Type must be one of: ${COMMUNICATION_TYPES.join(', ')}`,
		);
	}

	const authorUserId = requirePositiveInt(input.authorUserId, 'Author User ID');
	const fromContactId = requirePositiveInt(input.fromContactId, 'From Contact ID');
	const contacts = parseContactIds(input.contacts);

	let body: IDataObject;

	if (communicationType === 'SMS') {
		const textPhoneNumberId =
			toPositiveInt(input.textPhoneNumberId) ??
			toPositiveInt(additionalOptions.textPhoneNumberId);
		if (textPhoneNumberId === undefined) {
			throw new CommunicationInputError(
				'SMS Number is required when Communication Type is SMS (the SMS_Number_ID of an outbound number in dp_SMS_Numbers)',
			);
		}

		const text = typeof input.subject === 'string' ? input.subject : String(input.subject ?? '');
		if (text.trim() === '') {
			throw new CommunicationInputError('Message Text is required for SMS');
		}
		if (text.length > SMS_MAX_LENGTH) {
			throw new CommunicationInputError(
				`Message Text must be ${SMS_MAX_LENGTH} characters or fewer for SMS`,
			);
		}

		body = {
			CommunicationType: 'SMS',
			AuthorUserId: authorUserId,
			FromContactId: fromContactId,
			ReplyToContactId: toPositiveInt(input.replyToContactId) ?? fromContactId,
			Subject: text,
			Body: text,
			Contacts: contacts,
			TextPhoneNumberId: textPhoneNumberId,
		};
	} else {
		requirePositiveInt(input.replyToContactId, 'Reply-To Contact ID');
		body = {
			CommunicationType: 'Email',
			AuthorUserId: input.authorUserId as number,
			FromContactId: input.fromContactId as number,
			ReplyToContactId: input.replyToContactId as number,
			Subject: input.subject as string,
			Body: input.body as string,
			Contacts: contacts,
		};
		if (additionalOptions.isBulkEmail !== undefined) {
			body.IsBulkEmail = additionalOptions.isBulkEmail;
		}
	}

	if (additionalOptions.startDate) {
		body.StartDate = additionalOptions.startDate;
	}
	if (additionalOptions.sendToContactParents !== undefined) {
		body.SendToContactParents = additionalOptions.sendToContactParents === true;
	}

	return body;
}

/** The subset of `getNodeParameter` that {@link readCommunicationInput} needs. */
export type CommunicationParamGetter = (
	name: string,
	fallback?: unknown,
	options?: { extractValue?: boolean },
) => unknown;

/**
 * Read the Send parameters for one item. Kept separate from the node so tests
 * can feed it parameters normalized by n8n's own NodeHelpers.getNodeParameters.
 */
export function readCommunicationInput(get: CommunicationParamGetter): CommunicationInput {
	const communicationType = get('communicationType');
	const isSms = communicationType === 'SMS';
	return {
		communicationType,
		authorUserId: get('authorUserId'),
		fromContactId: get('fromContactId'),
		replyToContactId: get('replyToContactId', 0),
		subject: get('subject', ''),
		// Body is hidden for SMS; the SMS text is sent in both fields.
		body: isSms ? undefined : get('body', ''),
		contacts: get('contacts'),
		textPhoneNumberId: isSms ? get('textPhoneNumberId', '', { extractValue: true }) : undefined,
		additionalOptions: (get('additionalOptions', {}) ?? {}) as IDataObject,
	};
}
