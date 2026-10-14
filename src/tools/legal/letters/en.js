/**
 * Letter templates in English. Every language file has the same shape:
 *
 *   common: words used around the body (date line, greeting, signature...)
 *   docs.<id>: { title, subject?, body: Item[] }
 *
 * An Item is a paragraph string, { if: 'field', text } (only when the field
 * is filled or ticked), { unless: 'field', text }, or { list: Item[] } for a
 * bulleted list. {field} is replaced with the form's value. Keep the legal
 * references (articles) exactly; they are the point of the letter.
 */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Subject:',
    greeting: 'Dear Sir or Madam,',
    closing: 'Yours faithfully,',
    signature: 'Signature',
    email: 'E-mail: {value}',
    phone: 'Phone: {value}',
    id: 'ID: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Data subject access request',
      subject: 'Request for access to personal data (Article 15 GDPR)',
      body: [
        'I am writing to exercise my right of access under Article 15 of Regulation (EU) 2016/679 (the General Data Protection Regulation, GDPR).',
        { if: 'reference', text: 'To help you identify me, my customer or account number with you is {reference}.' },
        'Please confirm whether you process personal data concerning me and, if so, provide me with:',
        {
          list: [
            { if: 'copy', text: 'a copy of all the personal data you hold about me (Article 15(3));' },
            'the purposes of the processing and the categories of personal data concerned;',
            'the recipients or categories of recipients to whom the data have been or will be disclosed, in particular recipients in third countries;',
            'the period for which the data will be stored, or the criteria used to determine it;',
            'the source of the data, where they were not collected from me;',
            'whether automated decision-making, including profiling, takes place, and meaningful information about the logic involved.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Under Article 12(3) GDPR, please reply without undue delay and in any event within one month of receiving this request. Under Article 12(5), the information must be provided free of charge.',
        'If I do not receive a complete reply within this period, I reserve the right to lodge a complaint with the data protection supervisory authority.',
      ],
    },
    gdprRectification: {
      title: 'Request for rectification of personal data',
      subject: 'Request for rectification of personal data (Article 16 GDPR)',
      body: [
        'I am writing to exercise my right to rectification under Article 16 of Regulation (EU) 2016/679 (GDPR).',
        { if: 'reference', text: 'My customer or account number with you is {reference}.' },
        'The following personal data you hold about me are inaccurate or incomplete:',
        '{incorrect}',
        'Please correct them as follows:',
        '{correct}',
        'Under Article 19 GDPR, please also inform every recipient to whom these data have been disclosed of the rectification.',
        'Please confirm the rectification without undue delay and in any event within one month of receiving this request (Article 12(3) GDPR).',
      ],
    },
    gdprErasure: {
      title: 'Request for erasure of personal data',
      subject: 'Request for erasure of personal data (Article 17 GDPR)',
      body: [
        'I am writing to exercise my right to erasure (“right to be forgotten”) under Article 17 of Regulation (EU) 2016/679 (GDPR).',
        { if: 'reference', text: 'My customer or account number with you is {reference}.' },
        'Please erase all personal data concerning me without undue delay, on the following grounds:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'the data are no longer necessary for the purposes for which they were collected (Article 17(1)(a));' },
            { if: 'groundConsent', text: 'I withdraw the consent on which the processing is based, and there is no other legal ground for it (Article 17(1)(b));' },
            { if: 'groundObjection', text: 'I object to the processing and there are no overriding legitimate grounds for it, or the data are processed for direct marketing (Article 17(1)(c));' },
            { if: 'groundUnlawful', text: 'the data have been processed unlawfully (Article 17(1)(d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'If you have made these data public or disclosed them to others, please take reasonable steps to inform them of this request (Articles 17(2) and 19 GDPR).',
        'Please confirm the erasure without undue delay and in any event within one month of receiving this request (Article 12(3) GDPR). If you consider that an exception applies, please state it and the reasons.',
      ],
    },
    gdprObjection: {
      title: 'Objection to the processing of personal data',
      subject: 'Objection to the processing of personal data (Article 21 GDPR)',
      body: [
        'I am writing to object, under Article 21 of Regulation (EU) 2016/679 (GDPR), to the processing of my personal data.',
        { if: 'reference', text: 'My customer or account number with you is {reference}.' },
        { if: 'marketing', text: 'I object to any processing of my personal data for direct marketing purposes, including profiling related to it. Under Article 21(3), you must stop this processing.' },
        { if: 'reasons', text: 'I object to the processing based on legitimate interests or on a task in the public interest, for the following reasons relating to my particular situation: {reasons}' },
        'Please stop the processing and confirm that you have done so without undue delay and in any event within one month of receiving this request (Article 12(3) GDPR).',
      ],
    },
    gdprPortability: {
      title: 'Request for data portability',
      subject: 'Request for data portability (Article 20 GDPR)',
      body: [
        'I am writing to exercise my right to data portability under Article 20 of Regulation (EU) 2016/679 (GDPR).',
        { if: 'reference', text: 'My customer or account number with you is {reference}.' },
        'Please provide the personal data concerning me that I have provided to you in a structured, commonly used and machine-readable format (for example CSV, JSON or XML).',
        { if: 'newController', text: 'Where technically feasible, please transmit these data directly to {newController} (Article 20(2)).' },
        'Please do so without undue delay and in any event within one month of receiving this request (Article 12(3) GDPR), free of charge.',
      ],
    },
    gdprConsent: {
      title: 'Withdrawal of consent',
      subject: 'Withdrawal of consent to the processing of personal data (Article 7(3) GDPR)',
      body: [
        'Under Article 7(3) of Regulation (EU) 2016/679 (GDPR), I withdraw, with immediate effect, my consent to the processing of my personal data for the following purpose: {processing}.',
        { if: 'reference', text: 'My customer or account number with you is {reference}.' },
        'Please stop this processing and, unless another legal ground applies, erase the data concerned (Article 17(1)(b) GDPR).',
        'Please confirm that you have acted on this within one month of receiving this letter (Article 12(3) GDPR).',
      ],
    },
    formalNotice: {
      title: 'Formal notice to pay',
      subject: 'Formal notice to pay {amount}',
      body: [
        'Under {basis}, you owe {senderName} the sum of {amount}, which was due on {dueDate} and remains unpaid.',
        '{senderName} hereby formally puts you on notice to pay this sum within {payDays} days of receiving this letter.',
        { if: 'iban', text: 'Please pay by bank transfer to account {iban}, held by {senderName}.' },
        { if: 'interest', text: 'Interest for late payment, as provided by the contract or by law, continues to accrue until the sum is paid in full.' },
        'If the sum is not paid within this period, {senderName} will take legal action to recover it without further notice, and will ask the court to order you to pay the costs.',
        'If you have already paid, please disregard this letter and send proof of payment.',
      ],
    },
    powerOfAttorney: {
      title: 'Power of attorney',
      body: [
        'I, the undersigned, {senderName}, residing at {senderAddress}{senderIdText}, hereby appoint',
        '{agentName}{agentAddressText}{agentIdText},',
        'as my attorney, to act in my name and on my behalf as follows:',
        '{powers}',
        'For this purpose, my attorney may sign, file and receive any documents and make any statements needed, before any authority or person.',
        { if: 'validUntil', text: 'This power of attorney is valid until {validUntil}, unless revoked earlier.' },
        { unless: 'validUntil', text: 'This power of attorney is valid until revoked in writing.' },
      ],
    },
  },
  /** Bits filled into the templates above. */
  parts: {
    senderIdText: ', identified by {value}',
    agentAddressText: ', residing at {value}',
    agentIdText: ', identified by {value}',
  },
};
