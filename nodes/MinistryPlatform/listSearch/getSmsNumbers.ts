import type {
	ILoadOptionsFunctions,
	INodeListSearchItems,
	INodeListSearchResult,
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
 * Active outbound SMS numbers. No $select / $orderby: `Default` is a SQL
 * reserved word, so the default-first sort happens client-side.
 */
export async function getSmsNumbers(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const response = (await mpApiRequest.call(this, 'GET', '/tables/dp_SMS_Numbers', {
		$filter: 'Active = 1',
	})) as SmsNumberRow[];

	return { results: toSmsNumberResults(Array.isArray(response) ? response : [], filter) };
}
