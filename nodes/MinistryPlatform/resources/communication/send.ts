import type { INodeProperties } from 'n8n-workflow';

const show = {
	operation: ['send'],
	resource: ['communication'],
};
const showEmail = { ...show, communicationType: ['Email'] };
const showSms = { ...show, communicationType: ['SMS'] };

export const communicationSendDescription: INodeProperties[] = [
	{
		displayName: 'Communication Type',
		name: 'communicationType',
		type: 'options',
		displayOptions: { show },
		options: [
			{
				name: 'Email',
				value: 'Email',
			},
			{
				name: 'SMS',
				value: 'SMS',
			},
		],
		default: 'Email',
		required: true,
		description: 'Whether to send an email or SMS text message',
	},
	{
		displayName: 'SMS Number',
		name: 'textPhoneNumberId',
		type: 'resourceLocator',
		displayOptions: { show: showSms },
		default: { mode: 'list', value: '' },
		// Not `required`: n8n blocks a node with a required-parameter issue from
		// running, which would stop pre-0.4.0 SMS nodes that set the number under
		// Additional Options. The node refuses an SMS without a number at runtime.
		description:
			'The outbound number to send from (dp_SMS_Numbers). Required for SMS: Ministry Platform rejects an SMS without one.',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'getSmsNumbers',
					searchable: true,
				},
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 1',
				validation: [
					{
						type: 'regex',
						properties: {
							regex: '^[1-9][0-9]*$',
							errorMessage: 'Enter the SMS_Number_ID (a positive whole number)',
						},
					},
				],
			},
		],
	},
	{
		displayName: 'Author User ID',
		name: 'authorUserId',
		type: 'number',
		displayOptions: { show },
		default: 0,
		required: true,
		description: 'The MP User ID of the communication author',
	},
	{
		displayName: 'From Contact ID',
		name: 'fromContactId',
		type: 'number',
		displayOptions: { show },
		default: 0,
		required: true,
		description: 'The Contact ID the message is sent from',
	},
	{
		displayName: 'Reply-To Contact ID',
		name: 'replyToContactId',
		type: 'number',
		displayOptions: { show: showEmail },
		default: 0,
		required: true,
		description: 'The Contact ID for replies',
	},
	{
		displayName: 'Reply-To Contact ID',
		name: 'replyToContactId',
		type: 'number',
		displayOptions: { show: showSms },
		default: 0,
		description: 'The Contact ID for replies. Leave at 0 to use the From Contact ID.',
	},
	{
		displayName: 'Subject',
		name: 'subject',
		type: 'string',
		displayOptions: { show: showEmail },
		default: '',
		required: true,
		description: 'The subject line of the email',
	},
	{
		displayName: 'Body',
		name: 'body',
		type: 'string',
		typeOptions: { rows: 5 },
		displayOptions: { show: showEmail },
		default: '',
		required: true,
		description: 'The body of the email (HTML supported)',
	},
	{
		displayName: 'Message Text',
		name: 'subject',
		type: 'string',
		typeOptions: { rows: 3 },
		displayOptions: { show: showSms },
		default: '',
		required: true,
		description:
			'The text message, up to 500 characters. Over 160 characters is sent (and billed) as several segments, and the SMS Number\'s Sender Label may be added in front.',
	},
	{
		displayName: 'Recipient Contact IDs',
		name: 'contacts',
		type: 'string',
		displayOptions: { show },
		default: '',
		required: true,
		placeholder: '12345, 67890',
		description:
			'Comma-separated list of Contact IDs to send to. For SMS, contacts without a mobile number, marked Do Not Text, or not opted in to texting may be skipped by Ministry Platform.',
	},
	{
		displayName: 'Additional Options',
		name: 'additionalOptions',
		type: 'collection',
		displayOptions: { show },
		placeholder: 'Add Option',
		default: {},
		options: [
			{
				displayName: 'Is Bulk Email',
				name: 'isBulkEmail',
				type: 'boolean',
				default: false,
				displayOptions: { show: { '/communicationType': ['Email'] } },
				description: 'Whether this is a bulk email (respects opt-out preferences)',
			},
			{
				displayName: 'Send To Contact Parents',
				name: 'sendToContactParents',
				type: 'boolean',
				default: false,
				description:
					'Whether the message goes to the Heads of Household of the selected recipients (dp_Communications.Send_To_Parents)',
			},
			{
				displayName: 'Text Phone Number ID (Deprecated)',
				name: 'textPhoneNumberId',
				type: 'number',
				default: 0,
				displayOptions: { show: { '/communicationType': ['SMS'] } },
				description:
					'Deprecated: use SMS Number above. Kept so SMS nodes saved before 0.4.0 keep their value; used only when SMS Number is empty.',
			},
			{
				displayName: 'Start Date',
				name: 'startDate',
				type: 'dateTime',
				default: '',
				description: 'Schedule the communication for a future date/time',
			},
		],
	},
];
