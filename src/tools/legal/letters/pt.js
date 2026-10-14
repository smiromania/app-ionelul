/** Modelos de carta em português europeu; estrutura em en.js. */
export default {
  common: {
    placeDate: '{place}, {date}',
    subject: 'Assunto:',
    greeting: 'Exmos. Senhores,',
    closing: 'Com os melhores cumprimentos,',
    signature: 'Assinatura',
    email: 'E-mail: {value}',
    phone: 'Telefone: {value}',
    id: 'Documento de identificação: {value}',
  },
  docs: {
    gdprAccess: {
      title: 'Pedido de acesso a dados pessoais',
      subject: 'Pedido de acesso a dados pessoais (artigo 15.º do RGPD)',
      body: [
        'Venho, pela presente, exercer o meu direito de acesso, nos termos do artigo 15.º do Regulamento (UE) 2016/679 (Regulamento Geral sobre a Proteção de Dados, RGPD).',
        { if: 'reference', text: 'Para facilitar a minha identificação, o meu número de cliente ou de conta junto de V. Exas. é {reference}.' },
        'Solicito que me confirmem se tratam dados pessoais que me digam respeito e, em caso afirmativo, que me facultem:',
        {
          list: [
            { if: 'copy', text: 'uma cópia de todos os dados pessoais que detêm sobre mim (artigo 15.º, n.º 3);' },
            'as finalidades do tratamento e as categorias dos dados pessoais em questão;',
            'os destinatários ou categorias de destinatários a quem os dados foram ou serão divulgados, nomeadamente os destinatários estabelecidos em países terceiros;',
            'o prazo de conservação dos dados ou os critérios usados para fixar esse prazo;',
            'a origem dos dados, se não tiverem sido recolhidos junto de mim;',
            'a existência de decisões automatizadas, incluindo a definição de perfis, e informações úteis relativas à lógica subjacente.',
          ],
        },
        { if: 'details', text: '{details}' },
        'Nos termos do artigo 12.º, n.º 3, do RGPD, solicito resposta sem demora injustificada e, em qualquer caso, no prazo de um mês a contar da receção do presente pedido. Nos termos do artigo 12.º, n.º 5, as informações devem ser prestadas a título gratuito.',
        'Caso não receba uma resposta completa neste prazo, reservo-me o direito de apresentar reclamação à Comissão Nacional de Proteção de Dados (CNPD) ou a outra autoridade de controlo competente.',
      ],
    },
    gdprRectification: {
      title: 'Pedido de retificação de dados pessoais',
      subject: 'Pedido de retificação de dados pessoais (artigo 16.º do RGPD)',
      body: [
        'Venho, pela presente, exercer o meu direito de retificação, nos termos do artigo 16.º do Regulamento (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'O meu número de cliente ou de conta junto de V. Exas. é {reference}.' },
        'Os seguintes dados pessoais que detêm sobre mim estão inexatos ou incompletos:',
        '{incorrect}',
        'Solicito que sejam retificados da seguinte forma:',
        '{correct}',
        'Nos termos do artigo 19.º do RGPD, solicito ainda que comuniquem a retificação a cada destinatário a quem estes dados tenham sido transmitidos.',
        'Solicito que me confirmem a retificação sem demora injustificada e, em qualquer caso, no prazo de um mês a contar da receção do presente pedido (artigo 12.º, n.º 3, do RGPD).',
      ],
    },
    gdprErasure: {
      title: 'Pedido de apagamento de dados pessoais',
      subject: 'Pedido de apagamento de dados pessoais (artigo 17.º do RGPD)',
      body: [
        'Venho, pela presente, exercer o meu direito ao apagamento dos dados («direito a ser esquecido»), nos termos do artigo 17.º do Regulamento (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'O meu número de cliente ou de conta junto de V. Exas. é {reference}.' },
        'Solicito que apaguem, sem demora injustificada, todos os dados pessoais que me digam respeito, pelos seguintes motivos:',
        {
          list: [
            { if: 'groundNotNeeded', text: 'os dados deixaram de ser necessários para a finalidade que motivou a sua recolha (artigo 17.º, n.º 1, alínea a));' },
            { if: 'groundConsent', text: 'retiro o consentimento em que se baseia o tratamento e não existe outro fundamento jurídico para o mesmo (artigo 17.º, n.º 1, alínea b));' },
            { if: 'groundObjection', text: 'oponho-me ao tratamento e não existem interesses legítimos prevalecentes que o justifiquem, ou os dados são tratados para efeitos de comercialização direta (artigo 17.º, n.º 1, alínea c));' },
            { if: 'groundUnlawful', text: 'os dados foram tratados ilicitamente (artigo 17.º, n.º 1, alínea d)).' },
          ],
        },
        { if: 'details', text: '{details}' },
        'Caso tenham tornado públicos estes dados ou os tenham divulgado a terceiros, solicito que tomem as medidas razoáveis para os informar do presente pedido (artigos 17.º, n.º 2, e 19.º do RGPD).',
        'Solicito que me confirmem o apagamento sem demora injustificada e, em qualquer caso, no prazo de um mês a contar da receção do presente pedido (artigo 12.º, n.º 3, do RGPD). Caso considerem aplicável alguma exceção, solicito que a indiquem, bem como os respetivos fundamentos.',
      ],
    },
    gdprObjection: {
      title: 'Oposição ao tratamento de dados pessoais',
      subject: 'Oposição ao tratamento de dados pessoais (artigo 21.º do RGPD)',
      body: [
        'Venho, pela presente, opor-me, nos termos do artigo 21.º do Regulamento (UE) 2016/679 (RGPD), ao tratamento dos meus dados pessoais.',
        { if: 'reference', text: 'O meu número de cliente ou de conta junto de V. Exas. é {reference}.' },
        { if: 'marketing', text: 'Oponho-me a qualquer tratamento dos meus dados pessoais para efeitos de comercialização direta, incluindo a definição de perfis relacionada com a mesma. Nos termos do artigo 21.º, n.º 3, V. Exas. devem cessar este tratamento.' },
        { if: 'reasons', text: 'Oponho-me ao tratamento baseado em interesses legítimos ou no exercício de funções de interesse público, pelos seguintes motivos relacionados com a minha situação particular: {reasons}' },
        'Solicito que cessem o tratamento e mo confirmem sem demora injustificada e, em qualquer caso, no prazo de um mês a contar da receção do presente pedido (artigo 12.º, n.º 3, do RGPD).',
      ],
    },
    gdprPortability: {
      title: 'Pedido de portabilidade dos dados',
      subject: 'Pedido de portabilidade dos dados (artigo 20.º do RGPD)',
      body: [
        'Venho, pela presente, exercer o meu direito de portabilidade dos dados, nos termos do artigo 20.º do Regulamento (UE) 2016/679 (RGPD).',
        { if: 'reference', text: 'O meu número de cliente ou de conta junto de V. Exas. é {reference}.' },
        'Solicito que me forneçam os dados pessoais que me digam respeito e que vos forneci, num formato estruturado, de uso corrente e de leitura automática (por exemplo CSV, JSON ou XML).',
        { if: 'newController', text: 'Sempre que tecnicamente possível, solicito que transmitam estes dados diretamente a {newController} (artigo 20.º, n.º 2).' },
        'Solicito que o façam a título gratuito, sem demora injustificada e, em qualquer caso, no prazo de um mês a contar da receção do presente pedido (artigo 12.º, n.º 3, do RGPD).',
      ],
    },
    gdprConsent: {
      title: 'Retirada do consentimento',
      subject: 'Retirada do consentimento para o tratamento de dados pessoais (artigo 7.º, n.º 3, do RGPD)',
      body: [
        'Nos termos do artigo 7.º, n.º 3, do Regulamento (UE) 2016/679 (RGPD), retiro, com efeitos imediatos, o meu consentimento para o tratamento dos meus dados pessoais para a seguinte finalidade: {processing}.',
        { if: 'reference', text: 'O meu número de cliente ou de conta junto de V. Exas. é {reference}.' },
        'Solicito que cessem este tratamento e, salvo se existir outro fundamento jurídico, apaguem os dados em causa (artigo 17.º, n.º 1, alínea b), do RGPD).',
        'Solicito que me confirmem o seguimento dado a este pedido no prazo de um mês a contar da receção da presente carta (artigo 12.º, n.º 3, do RGPD).',
      ],
    },
    formalNotice: {
      title: 'Interpelação para pagamento',
      subject: 'Interpelação para pagamento de {amount}',
      body: [
        'Nos termos de {basis}, encontra-se em dívida para com {senderName} a quantia de {amount}, vencida em {dueDate} e que permanece por pagar.',
        'Pela presente, {senderName} interpela formalmente V. Exas. para procederem ao pagamento desta quantia no prazo de {payDays} dias a contar da receção da presente carta.',
        { if: 'iban', text: 'O pagamento poderá ser efetuado por transferência bancária para a conta {iban}, titulada por {senderName}.' },
        { if: 'interest', text: 'Os juros de mora previstos no contrato ou na lei continuam a vencer-se até ao integral pagamento da quantia em dívida.' },
        'Caso a quantia não seja paga neste prazo, {senderName} recorrerá aos meios judiciais para a sua cobrança, sem necessidade de nova interpelação, e requererá ao tribunal a condenação de V. Exas. no pagamento das custas.',
        'Caso já tenham efetuado o pagamento, queiram desconsiderar a presente carta e enviar o respetivo comprovativo.',
      ],
    },
    powerOfAttorney: {
      title: 'Procuração',
      body: [
        'Eu, abaixo assinado(a), {senderName}, residente em {senderAddress}{senderIdText}, pela presente constituo meu(minha) bastante procurador(a)',
        '{agentName}{agentAddressText}{agentIdText},',
        'a quem confiro os poderes necessários para, em meu nome e em minha representação, praticar o seguinte:',
        '{powers}',
        'Para o efeito, o(a) procurador(a) poderá assinar, apresentar e receber quaisquer documentos e prestar quaisquer declarações necessárias, perante quaisquer autoridades ou pessoas.',
        { if: 'validUntil', text: 'A presente procuração é válida até {validUntil}, salvo revogação anterior.' },
        { unless: 'validUntil', text: 'A presente procuração é válida até ser revogada por escrito.' },
      ],
    },
  },
  parts: {
    senderIdText: ', portador(a) do documento de identificação {value}',
    agentAddressText: ', residente em {value}',
    agentIdText: ', portador(a) do documento de identificação {value}',
  },
};
