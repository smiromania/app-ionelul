/** Modèles de lettres en français ; structure décrite dans en.js. */
export default {
  common: {
    placeDate: '{place}, le {date}',
    subject: 'Objet :',
    greeting: 'Madame, Monsieur,',
    closing: 'Veuillez agréer, Madame, Monsieur, l’expression de mes salutations distinguées.',
    signature: 'Signature',
    email: 'Courriel : {value}',
    phone: 'Téléphone : {value}',
    id: 'Pièce d’identité : {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Demande d’accès aux données personnelles',
      subject: 'Demande d’accès aux données à caractère personnel (article 15 du RGPD)',
      body: [
        'Par la présente, j’exerce mon droit d’accès prévu à l’article 15 du règlement (UE) 2016/679 (règlement général sur la protection des données, RGPD).',
        { if: 'reference', text: 'Afin de faciliter mon identification, je vous indique que mon numéro de client ou de compte auprès de vous est le {reference}.' },
        'Je vous prie de me confirmer si des données à caractère personnel me concernant font l’objet d’un traitement et, dans l’affirmative, de me communiquer :',
        {
          list: [
            { if: 'copy', text: 'une copie de l’ensemble des données à caractère personnel me concernant que vous détenez (article 15, paragraphe 3, du RGPD) ;' },
            'les finalités du traitement et les catégories de données à caractère personnel concernées ;',
            'les destinataires ou catégories de destinataires auxquels les données ont été ou seront communiquées, en particulier les destinataires établis dans des pays tiers ;',
            'la durée de conservation des données envisagée ou, lorsque ce n’est pas possible, les critères utilisés pour déterminer cette durée ;',
            'toute information disponible quant à la source des données, lorsqu’elles n’ont pas été collectées auprès de moi ;',
            'l’existence d’une prise de décision automatisée, y compris un profilage, et des informations utiles concernant la logique sous-jacente.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Conformément à l’article 12, paragraphe 3, du RGPD, je vous remercie de me répondre dans les meilleurs délais et en tout état de cause dans un délai d’un mois à compter de la réception de la présente demande. Conformément à l’article 12, paragraphe 5, ces informations doivent être fournies à titre gratuit.',
        'À défaut de réponse complète dans ce délai, je me réserve le droit d’introduire une réclamation auprès de l’autorité de contrôle compétente, en France la CNIL.',
      ],
    },
    gdprRectification: {
      title: 'Demande de rectification des données personnelles',
      subject: 'Demande de rectification de données à caractère personnel (article 16 du RGPD)',
      body: [
        'Par la présente, j’exerce mon droit de rectification prévu à l’article 16 du règlement (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'Mon numéro de client ou de compte auprès de vous est le {reference}.' },
        'Les données à caractère personnel suivantes que vous détenez à mon sujet sont inexactes ou incomplètes :',
        '{incorrect}',
        'Je vous prie de les rectifier comme suit :',
        '{correct}',
        'Conformément à l’article 19 du RGPD, je vous prie également de notifier cette rectification à chacun des destinataires auxquels ces données ont été communiquées.',
        'Je vous remercie de me confirmer la rectification dans les meilleurs délais et en tout état de cause dans un délai d’un mois à compter de la réception de la présente demande (article 12, paragraphe 3, du RGPD).',
      ],
    },
    gdprErasure: {
      title: 'Demande d’effacement des données personnelles',
      subject: 'Demande d’effacement de données à caractère personnel (article 17 du RGPD)',
      body: [
        'Par la présente, j’exerce mon droit à l’effacement (« droit à l’oubli ») prévu à l’article 17 du règlement (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'Mon numéro de client ou de compte auprès de vous est le {reference}.' },
        'Je vous prie d’effacer dans les meilleurs délais l’ensemble des données à caractère personnel me concernant, pour les motifs suivants :',
        {
          list: [
            { if: 'groundNotNeeded', text: 'les données ne sont plus nécessaires au regard des finalités pour lesquelles elles ont été collectées (article 17, paragraphe 1, point a), du RGPD) ;' },
            { if: 'groundConsent', text: 'je retire le consentement sur lequel est fondé le traitement, et il n’existe pas d’autre fondement juridique à celui-ci (article 17, paragraphe 1, point b), du RGPD) ;' },
            { if: 'groundObjection', text: 'je m’oppose au traitement et il n’existe pas de motif légitime impérieux pour celui-ci, ou les données sont traitées à des fins de prospection (article 17, paragraphe 1, point c), du RGPD) ;' },
            { if: 'groundUnlawful', text: 'les données ont fait l’objet d’un traitement illicite (article 17, paragraphe 1, point d), du RGPD).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Si vous avez rendu ces données publiques ou les avez communiquées à des tiers, je vous prie de prendre les mesures raisonnables pour les informer de la présente demande (articles 17, paragraphe 2, et 19 du RGPD).',
        'Je vous remercie de me confirmer l’effacement dans les meilleurs délais et en tout état de cause dans un délai d’un mois à compter de la réception de la présente demande (article 12, paragraphe 3, du RGPD). Si vous estimez qu’une exception s’applique, je vous prie de l’indiquer en précisant vos motifs.',
      ],
    },
    gdprObjection: {
      title: 'Opposition au traitement des données personnelles',
      subject: 'Opposition au traitement de données à caractère personnel (article 21 du RGPD)',
      body: [
        'Par la présente, je m’oppose, sur le fondement de l’article 21 du règlement (UE) 2016/679 (RGPD), au traitement de mes données à caractère personnel.',
        { if: 'reference', text: 'Mon numéro de client ou de compte auprès de vous est le {reference}.' },
        { if: 'marketing', text: 'Je m’oppose à tout traitement de mes données à caractère personnel à des fins de prospection, y compris au profilage lié à une telle prospection. Conformément à l’article 21, paragraphe 3, du RGPD, vous devez cesser ce traitement.' },
        { if: 'reasons', text: 'Je m’oppose au traitement fondé sur l’intérêt légitime ou sur l’exécution d’une mission d’intérêt public, pour les raisons suivantes tenant à ma situation particulière : {reasons}' },
        'Je vous prie de cesser ce traitement et de me le confirmer dans les meilleurs délais et en tout état de cause dans un délai d’un mois à compter de la réception de la présente demande (article 12, paragraphe 3, du RGPD).',
      ],
    },
    gdprPortability: {
      title: 'Demande de portabilité des données',
      subject: 'Demande de portabilité des données (article 20 du RGPD)',
      body: [
        'Par la présente, j’exerce mon droit à la portabilité des données prévu à l’article 20 du règlement (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'Mon numéro de client ou de compte auprès de vous est le {reference}.' },
        'Je vous prie de me transmettre les données à caractère personnel me concernant que je vous ai fournies, dans un format structuré, couramment utilisé et lisible par machine (par exemple CSV, JSON ou XML).',
        { if: 'newController', text: 'Lorsque cela est techniquement possible, je vous prie de transmettre directement ces données à {newController} (article 20, paragraphe 2, du RGPD).' },
        'Je vous remercie d’y procéder à titre gratuit, dans les meilleurs délais et en tout état de cause dans un délai d’un mois à compter de la réception de la présente demande (article 12, paragraphe 3, du RGPD).',
      ],
    },
    gdprConsent: {
      title: 'Retrait du consentement',
      subject: 'Retrait du consentement au traitement de données à caractère personnel (article 7, paragraphe 3, du RGPD)',
      body: [
        'Conformément à l’article 7, paragraphe 3, du règlement (UE) 2016/679 (RGPD), je retire, avec effet immédiat, mon consentement au traitement de mes données à caractère personnel pour la finalité suivante : {processing}.',
        { if: 'reference', text: 'Mon numéro de client ou de compte auprès de vous est le {reference}.' },
        'Je vous prie de cesser ce traitement et, sauf autre fondement juridique, d’effacer les données concernées (article 17, paragraphe 1, point b), du RGPD).',
        'Je vous remercie de me confirmer les suites données à ce courrier dans un délai d’un mois à compter de sa réception (article 12, paragraphe 3, du RGPD).',
      ],
    },
    formalNotice: {
      title: 'Mise en demeure de payer',
      subject: 'Mise en demeure de payer la somme de {amount}',
      body: [
        'En vertu de {basis}, vous êtes redevable envers {senderName} de la somme de {amount}, exigible depuis le {dueDate} et demeurée impayée à ce jour.',
        'Par la présente, {senderName} vous met en demeure de régler cette somme dans un délai de {payDays} jours à compter de la réception de la présente lettre.',
        { if: 'iban', text: 'Le paiement peut être effectué par virement bancaire sur le compte {iban}, ouvert au nom de {senderName}.' },
        { if: 'interest', text: 'Les intérêts de retard prévus par le contrat ou par la loi continuent de courir jusqu’à complet paiement.' },
        'À défaut de paiement dans ce délai, {senderName} engagera, sans autre avis, une action en justice afin d’obtenir le recouvrement de cette somme et demandera au tribunal de mettre les frais de procédure à votre charge.',
        'Si vous avez déjà procédé au paiement, veuillez ne pas tenir compte de la présente lettre et en transmettre le justificatif.',
      ],
    },
    powerOfAttorney: {
      title: 'Procuration',
      body: [
        'Je soussigné(e), {senderName}, demeurant {senderAddress}{senderIdText}, donne par la présente procuration à',
        '{agentName}{agentAddressText}{agentIdText},',
        'pour agir en mon nom et pour mon compte aux fins suivantes :',
        '{powers}',
        'À cet effet, le mandataire pourra signer, déposer et retirer tous documents et faire toutes déclarations nécessaires, auprès de toute autorité ou personne.',
        { if: 'validUntil', text: 'La présente procuration est valable jusqu’au {validUntil}, sauf révocation antérieure.' },
        { unless: 'validUntil', text: 'La présente procuration est valable jusqu’à sa révocation par écrit.' },
      ],
    },
  },
  parts: {
    senderIdText: ', identifié(e) par {value}',
    agentAddressText: ', demeurant {value}',
    agentIdText: ', identifié(e) par {value}',
  },
};
