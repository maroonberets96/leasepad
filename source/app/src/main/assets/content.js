// Wording and lists used by the screens and the PDF pack. Adapted from standard sign-up documents.
// Change the wording here whenever the source templates change.
(function () {
  const C = {};

  C.ORG = {
    name: 'Oakridge Housing Ltd',
    address: ['Oakridge House', '1 Example Street', 'London AB1 2CD'],
    phone: '020 7946 0100',
    web: 'www.example.org',
    email: 'admin@example.org',
    footer: 'Oakridge Housing Limited. Registered Society No: 10000R. Regulator of Social Housing Registration No: C0000.'
  };
  // Where finished packs are emailed. The officer can change the address in the email before sending.
  C.OFFICE_TO = 'admin@example.org';
  // From the standing order mandate
  C.BANK = {
    bank: 'Bank name and branch',
    account: 'OAKRIDGE HOUSING LTD RENT ACCOUNT', sort: '00-00-00', number: '00000000'
  };
  C.PORTAL = 'https://portal.example.org';
  // From "7. Info on property insurance"
  C.INSURANCE = { name: 'National Housing Federation: My Home Contents Insurance', phone: '0345 450 7288' };
  C.HOW_TO_RENT = 'www.gov.uk/government/publications/how-to-rent';

  // Lettings checklist
  C.TENANCY_TYPES = ['Assured', 'Assured Shorthold', 'AST (HFI)', 'Licence', 'Permanent', 'Shortlife', 'Homeless Family (TA)', 'Srd/Acc', 'Hostel'];
  C.PROPERTY_TYPES = ['House', 'Flat', 'Maisonette', 'Bedsit', 'Room'];
  C.FLOORS = ['Ground', '1st', '2nd', '3rd', '4th', '5th+'];

  // Acceptable ID and proof of income, from the on-boarding procedure
  C.ID_TYPES = ['Passport', 'Driving licence', 'Birth certificate', 'Letter from DWP', 'Pay slip', 'Bank statement', 'Other'];
  C.INCOME_TYPES = ['Letter from DWP', 'Universal Credit statement', 'Payslips', 'Bank statements', 'Other'];

  // What the Cluster Rep must explain (procedure, notes 1 to 3)
  C.EXPLAINED = [
    { id: 'terms', text: 'The rights and obligations in the agreement, and that it is legally binding' },
    { id: 'rent', text: 'The difference between core rent and service charge, including any ineligible service charge' },
    { id: 'pay', text: 'Paying rent when due, and that standing order or direct debit is our preferred method' },
    { id: 'repairs', text: 'How to report repairs: the MyTenancy portal first, phone for emergencies' },
    { id: 'utilities', text: 'Moving gas, electricity, water, council tax, TV licence and internet into their name (if they have exclusive use)' },
    { id: 'insurance', text: 'Our insurance covers the building only, so they should get home contents insurance' },
    { id: 'contacts', text: "How to contact their Cluster Rep (the details are on the pack's welcome page)" }
  ];

  // Documents Given. "auto" ones are pages of the pack itself, so they are always given.
  // "attach" ones are property/onboarding PDFs not built into the app: the officer is prompted to attach the PDF (or give a copy).
  C.GIVEN = [
    { id: 'agreement', text: 'Tenancy agreement or licence, signed', auto: true },
    { id: 'breakdown', text: 'Rent and service charge breakdown', auto: true },
    { id: 'data', text: 'Data disclosure form (fair processing notice)', auto: true },
    { id: 'payform', text: 'Pay to landlord form', auto: true },
    { id: 'mandate', text: 'Standing order mandate', auto: true },
    { id: 'insurance', text: 'Information on property insurance', auto: true },
    { id: 'portal', text: 'MyTenancy portal and repairs information', auto: true },
    { id: 'gna', text: 'Good Neighbourhood Agreement', auto: true, hostel: true },
    { id: 'howtorent', text: 'How to Rent guide (gov.uk), given or signposted' },
    { id: 'gas', text: 'Copy of gas safety certificate (CP12)', na: 'No gas supply', attach: 'Gas Safety Certificate' },
    { id: 'elec', text: 'Copy of electrical safety certificate (EICR)', attach: 'Electrical Safety Certificate (EICR)' },
    { id: 'inventory', text: 'Inventory and schedule of condition', na: 'Unfurnished', attach: 'Inventory and Schedule of Condition' },
    { id: 'handbook', text: "LeasePad's Tenant Handbook (tenant info guide)", attach: 'Tenant Handbook' }
  ];

  // Documents Collected: Yes or No. A No needs a note saying what was agreed.
  C.COLLECTED = [
    { id: 'id', text: '2 forms of identification, one with a photograph', pick: 'ID_TYPES', min: 2 },
    { id: 'ni', text: 'Proof of National Insurance number' },
    { id: 'income', text: 'Proof of income or entitlement to public funds', pick: 'INCOME_TYPES', min: 1 },
    { id: 'advance', text: "A week's rent in advance" },
    { id: 'bank', text: 'Bank statement' },
    { id: 'meters', text: 'Gas and electricity meters checked', meters: true }
  ];

  C.FPN_TITLE = 'GDPR Fair Processing Notice';
  C.FPN_SUB = '(How We Use Your Personal Information)';
  C.FPN = [
    {
      "p": "This Fair Processing Notice explains what information Oakridge Housing collects about you, when we collect it and how we use this. It complies with Data Protection legislation including the General Data Protection Regulation. During the course of our business activities we will process personal data, which may be held on paper, or electronically."
    },
    {
      "p": "If you have any queries about this Fair Processing Notice, how we use your personal information, or if you require a copy of this Fair Processing Notice in an alternative format (such as large print, Braille or an audio recording), you can contact Oakridge Housing at:"
    },
    {
      "addr": [
        "Oakridge Housing",
        "Oakridge House",
        "1 Example Street",
        "London",
        "AB1 2CD",
        "info@example.org"
      ]
    },
    {
      "p": "Any questions relating to this notice and our privacy practices should be sent to our Data Protection Officer at dpo@example.org."
    },
    {
      "p": "We collect information about you:"
    },
    {
      "li": [
        "when you apply for housing with us, become a tenant or licensee, request services or repairs, or otherwise provide us with your personal details;",
        "when you apply to become a member of the Association;",
        "when you apply for a job;",
        "from your use of our online services, whether to report any tenancy or property-related issues, make a complaint or otherwise;",
        "our website also gathers information from on-line cookies;",
        "CCTV images if you visit our office;",
        "from your arrangements to make payment to us (such as bank details, payment card numbers, employment details, benefit entitlement and any other income and expenditure related information)."
      ]
    },
    {
      "p": "We collect the following information about you:"
    },
    {
      "li": [
        "name;",
        "address;",
        "telephone number;",
        "e-mail address;",
        "National Insurance Number;",
        "Next of Kin;",
        "proof of your identity / photo ID;",
        "health information including disability; and",
        "ethnicity."
      ]
    },
    {
      "p": "We receive the following information from third parties:"
    },
    {
      "li": [
        "Benefits information, including awards of Housing Benefit/ Universal Credit;",
        "Payments made by you to us;",
        "Complaints or other communications regarding behaviour or other alleged breaches of the terms of your contract with us, including information obtained from the Police;",
        "Reports as to the conduct or condition of your tenancy, including references from previous tenancies, and complaints of anti-social behaviour;",
        "Health or care information from local authorities, the NHS and social care services. For example, to allow us to progress adaptations to your home;",
        "Enquiries on your behalf and with your consent from local councillors and MPs."
      ]
    },
    {
      "h": "Why we need this information about you and how it will be used"
    },
    {
      "p": "We need your information and will use your information:"
    },
    {
      "li": [
        "to undertake and perform our obligations and duties to you in accordance with the terms of our contract with you – our tenancy agreement or licence;",
        "to enable us to supply you with the services and information which you have requested;",
        "to enable us to respond to your repair request, housing application and complaints made;",
        "to analyse the information we collect so that we can administer, support and improve and develop our business and the services we offer;",
        "to contact you in order to send you details of any changes to our services or supplies which may affect you; and",
        "to contact you for your views on our products and services."
      ]
    },
    {
      "h": "What is our legal basis for using your personal information?"
    },
    {
      "p": "We will only use your personal information where it is permitted by law and where:"
    },
    {
      "li": [
        "we need to use your personal information to perform our contract with you;",
        "we need to use your personal information to comply with our legal or regulatory obligations as a housing association and registered charity;",
        "you have given us your consent to use your personal information for a particular purpose (if consent is needed, we will ask this from you separately); and",
        "it is in our legitimate interests to process your personal information (such as our legitimate interests to identify improvements in our services to you, and our legitimate interests to obtain feedback on our services) and there is no disadvantage to you or risk to your personal information."
      ]
    },
    {
      "p": "If you do not provide us with the personal information we request from you, we may not be able to offer you our services or continue to administer any services that you have with us."
    },
    {
      "h": "Sharing of Your Information"
    },
    {
      "p": "The information you provide to us will be treated by us as confidential and will be processed only by our employees or third-party suppliers based within the UK/EEA."
    },
    {
      "p": "We may disclose your information to other third parties for the purposes set out in this notice or for purposes approved by you, including the following:"
    },
    {
      "li": [
        "If we enter into a joint venture with or merge with another business entity, your information may be disclosed to our new business partners or owners;",
        "If we instruct repair or maintenance works, your information may be disclosed to any contractor;",
        "If we are investigating a complaint, information may be disclosed to the Police, Local Authority Departments, Housing Ombudsman or the Fire & Rescue Service and others involved in any complaint, whether investigating the complaint or otherwise;",
        "If we are updating tenancy details, your information may be disclosed to third parties (such as utility companies and Local Authority);",
        "If we are investigating payments made or otherwise, your information may be disclosed to payment processors, Local Authority and the Department of Work & Pensions;",
        "If we are conducting a survey of our products and/ or service, your information may be disclosed to third parties assisting in the compilation and analysis of the survey results"
      ]
    },
    {
      "p": "Unless required to do so by law, we will not otherwise share, sell or distribute any of the information you provide to us without your consent."
    },
    {
      "h": "Transfers outside the UK and Europe"
    },
    {
      "p": "The information you provide to us will only be transferred and/or stored within the UK and EEA."
    },
    {
      "h": "Security"
    },
    {
      "p": "When you give us information we take steps to make sure that your personal information is kept secure and safe including:"
    },
    {
      "li": [
        "Network passwords for data servers;",
        "Lock screen with password activation;",
        "Each authorised user has a private password known only to themselves;",
        "Regular prompts for password amendments;",
        "Application permissions and access restricted to authorised staff who require it;",
        "Internet Firewall;",
        "Anti-virus/malware software;",
        "Password protected mobile devices;",
        "Secure office environment including CCTV coverage;",
        "Strict control of the use of memory sticks;",
        "Clear Desk Policy-Ensuring no personal data is left on staff desks when the office is closed."
      ]
    },
    {
      "h": "How long we will keep your information"
    },
    {
      "p": "We review our data retention periods regularly and will only hold your personal data for as long as is necessary for the relevant activity, or as required by law (we may be legally required to hold some types of information), or as set out in any relevant contract we have with you. Generally, we will hold your information for the duration of your tenancy."
    },
    {
      "p": "After the relevant retention period has expired, the information will be securely destroyed or otherwise put beyond use."
    },
    {
      "h": "Your Rights"
    },
    {
      "p": "You have the right at any time to:"
    },
    {
      "li": [
        "ask for a copy of the information about you held by us in our records",
        "require us to correct any inaccuracies in your information",
        "make a request to us to delete the personal data we hold about you",
        "object to receiving any marketing communications from us",
        "ask for a copy of your personal information to be provided to you or a third party in a portable format",
        "where we have sought your consent to process your personal information, you have a right to withdraw your consent at any time"
      ]
    },
    {
      "p": "If you would like to exercise any of your rights above please contact us at info@example.org"
    },
    {
      "p": "You also have the right to complain to the Information Commissioner’s Office in relation to our use of your information. The Information Commissioner’s Office contact details are noted below:"
    },
    {
      "addr": [
        "The Information Commissioner’s Office Wycliffe House",
        "Water Lane Wilmslow SK9 5AF",
        "https://ico.org.uk/concerns/ 0303 123 1113"
      ]
    },
    {
      "p": "The accuracy of your information is important to us - please help us keep our records updated by informing us of any changes to your email address and other contact details."
    },
    {
      "p": "We will not disclose this information to any other person or organisation without your permission."
    }
  ];
  C.FPN_OBJECT = 'If you object to such disclosure, please tick this box.';
  C.FPN_AGREE = 'Please sign here to show that you agree to us using your data this way. I agree to the use of my data.';

  // "5. Pay to Landlord Form"
  C.PAY_TO_LANDLORD = {
    tenant: 'I confirm that I wish for my rent payments to be made directly to Oakridge Housing as listed above. I understand that this information may be shared with relevant agencies for the purpose of processing payments.',
    landlord: 'We confirm that we are the Landlord for the above-named tenant and that the rent and tenancy details provided are accurate.'
  };

  // "1. standing-order-mandate": what the tenant agrees to when they sign the mandate page
  C.SO_DECL = 'I have checked the standing order mandate in this pack and instruct my bank to make the payments shown on it to Oakridge Housing until further notice.';

  // "7. Info on property insurance", as a page of the pack
  C.INSURANCE_INFO = [
    'Oakridge Housing insures the building you live in. Our insurance does not cover your own belongings: furniture, clothes, electrical goods, carpets, curtains or anything else that is yours.',
    'We advise all new tenants to take out home contents insurance, so that you are covered if your belongings are damaged, lost or stolen, for example through fire, flood, a burst pipe or burglary.',
    'We recommend the National Housing Federation "My Home Contents Insurance" scheme, which is designed for social housing tenants and lets you pay weekly or monthly. Phone ' + C.INSURANCE.phone + ', or see the My Home flyers in this pack.',
    'You can choose any other insurer if you prefer. Please tell your Cluster Rep if you need help arranging cover.'
  ];

  // "8. Hostel only Good Neighbourhood Agreement". {place} is filled in with the hostel address.
  C.GNA = {
    intro: 'This agreement is a voluntary commitment by all residents of {place} to promote a respectful, safe, and inclusive living environment. It complements the terms of the Licence Agreement already signed by all tenants.',
    values: ['Treat each other with respect, kindness, and tolerance.', 'Celebrate diversity and be mindful of cultural differences.', 'Support a peaceful and cooperative atmosphere.'],
    sections: [
      ['Noise and Consideration', ['Keep noise to a minimum, especially between 10 PM and 8 AM.', 'Use headphones for music or media in shared spaces.', 'Avoid disruptive behaviour in hallways and common areas.']],
      ['Cleanliness and Hygiene', ['Keep my room and shared areas clean and tidy.', 'Dispose of rubbish properly and recycle where possible.', 'Report maintenance issues promptly.']],
      ['Shared Spaces', ["Respect others' use of kitchens, bathrooms, and laundry utensils.", 'Clean up after myself and leave spaces ready for the next person.', 'Avoid monopolizing shared facilities.']],
      ['Safety and Security', ['Keep doors locked and report suspicious activity.', 'Avoid bringing unauthorised guests into the hostel.', 'Follow fire safety and emergency procedures.', 'Do not have guests outside the official hours (9:00am - 10:00pm)']],
      ['Conflict Resolution', ['Address disagreements calmly and respectfully.', 'Seek help from hostel warden or Oakridge Housing staff if needed.', 'Avoid gossip, bullying, or harassment of any kind.']],
      ['Community Spirit', ['Participate in hostel events and initiatives when possible.', 'Offer help to fellow residents when appropriate.', 'Respect staff and their role in maintaining the hostel.']]
    ],
    close: 'By signing below, I acknowledge and commit to upholding this Good Neighbourhood Agreement during my stay at {place}.'
  };

  window.CONTENT = C;
})();
