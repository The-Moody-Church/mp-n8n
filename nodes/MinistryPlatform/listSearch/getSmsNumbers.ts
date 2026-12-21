import {
	NodeOperationError,
	type ILoadOptionsFunctions,
	type INodeListSearchItems,
	type INodeListSearchResult,
} from 'n8n-workflow';
import { mpApiRequest } from '../shared/transport';

export interface SmsNumberRow {
	SMS_Number_ID: number;
	Number_Title?: string | null;
	SMS_Number?: string | null;
	Default?: boolean | null;
	Sender_Label?: string | null;
}

/**
 * Shape dp_SMS_Numbers rows into dropdown items: the default number first, then
 * by title. Labels read "Title (number) — default".
 */
export function toSmsNumberResults(rows: SmsNumberRow[], filter?: string): INodeListSearchItems[] {
	const sorted = [...rows].sort((a, b) => {
		if (Boolean(a.Default) !== Boolean(b.Default)) return a.Default ? -1 : 1;
		return (a.Number_Title ?? '').localeCompare(b.Number_Title ?? '');
	});

	let results = sorted.map((row) => {
		const title = row.Number_Title?.trim() || `SMS Number ${row.SMS_Number_ID}`;
		const number = row.SMS_Number?.trim();
		const label = number ? `${title} (${number})` : title;
		return {
			name: row.Default ? `${label} — default` : label,
			value: String(row.SMS_Number_ID),
		};
	});

	if (filter) {
		const lowerFilter = filter.toLowerCase();
		results = results.filter(
			(r) => r.name.toLowerCase().includes(lowerFilter) || r.value === filter.trim(),
		);
	}

	return results;
}

/**
 * Shown when MP refuses the read. In the MP GUI the table is the
 * "Outbound SMS Numbers" page, which is what an admin needs to grant.
 */
export const SMS_NUMBERS_NO_ACCESS_MESSAGE =
	"This MP API client can't read Outbound SMS Numbers (dp_SMS_Numbers). Switch SMS Number to By ID and enter the SMS_Number_ID, or ask an MP admin to give the API client's user read access to the Outbound SMS Numbers page.";

/** MP answers a table the API client's user can't read with a 500 saying so. */
export function isNoTableAccessError(error: unknown): boolean {
	if (error === null || typeof error !== 'object') return false;
	const { message, description } = error as { message?: unknown; description?: unknown };
	return [message, description].some(
		(text) => typeof text === 'string' && /does not have access to the table/i.test(text),
	);
}

/**
 * Active outbound SMS numbers. No $select / $orderby: `Default` is a SQL
 * reserved word, so the default-first sort happens client-side.
 */
export async function getSmsNumbers(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	let response: unknown;
	try {
		response = await mpApiRequest.call(this, 'GET', '/tables/dp_SMS_Numbers', {
			$filter: 'Active = 1',
		});
	} catch (error) {
		if (isNoTableAccessError(error)) {
			throw new NodeOperationError(this.getNode(), SMS_NUMBERS_NO_ACCESS_MESSAGE);
		}
		throw new NodeOperationError(this.getNode(), error as Error);
	}

	return {
		results: toSmsNumberResults(
			Array.isArray(response) ? (response as SmsNumberRow[]) : [],
			filter,
		),
	};
}
